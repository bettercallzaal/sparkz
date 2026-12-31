import { z } from "zod";
import { POIDH_CHAIN_ID, POIDH_SITE } from "./abi";

// poidh albums. An album is NOT on chain: it is one text field in poidh's own database,
// set through poidh's public tRPC route bounties.addToAlbum. Read in poidh-app at commit
// 6b41a75 (31 Dec 2026), src/trpc/routers/bounties.ts lines 208 to 275:
//   - no sign-in is needed;
//   - it can be set ONCE, while the bounty has no album and is under 5 minutes old
//     (ALBUM_WINDOW_MS, line 26). After that only a poidh admin can set or change it.
// poidh's own create form does the same two calls right after the wallet confirms
// (src/components/bounty/FormBounty.tsx lines 246 to 280): look the bounty up by its
// on-chain id until poidh has indexed it, then set the album on poidh's own id.
// This is poidh's internal route, not a documented API. If poidh changes it, filing fails
// and the bounty itself is untouched: nothing here spends, signs or changes the chain.

// Same rule as poidh's form (FormBounty.tsx line 39): lowercase letters, single hyphens
// between words, 30 characters at most.
export const ALBUM_PATTERN = /^[a-z]+(?:-[a-z]+)*$/;
export const ALBUM_MAX = 30;
// poidh refuses the album after this long. Sparkz stops trying a little earlier.
export const ALBUM_WINDOW_MS = 5 * 60 * 1000;

export function normalizeAlbum(raw: string): string {
  return raw.trim().toLowerCase();
}

export const albumSlug = z
  .string()
  .transform(normalizeAlbum)
  .refine((s) => s.length <= ALBUM_MAX && ALBUM_PATTERN.test(s), "album is lowercase letters with single hyphens, 30 characters at most");

export type AlbumResult =
  | "set" // poidh saved the album
  | "indexing" // poidh has not indexed the bounty yet: ask again in a few seconds
  | "refused" // poidh said no: too late, or the bounty already has an album
  | "unavailable"; // poidh could not be reached or answered in a shape we do not know

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const TRPC = `${POIDH_SITE}/api/trpc`;
const TIMEOUT_MS = 8_000;

// One attempt. Never throws: every failure is a named result.
export async function fileInAlbum(onChainId: string, album: string, fetchImpl: FetchLike = fetch): Promise<AlbumResult> {
  let poidhId: number;
  try {
    const input = encodeURIComponent(JSON.stringify({ json: { id: Number(onChainId), chainId: POIDH_CHAIN_ID } }));
    const res = await fetchImpl(`${TRPC}/bounties.isNewlyCreated?input=${input}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return "unavailable";
    const row = (await res.json())?.result?.data?.json;
    if (row === null) return "indexing";
    if (typeof row?.id !== "number") return "unavailable";
    poidhId = row.id;
  } catch {
    return "unavailable";
  }
  try {
    const res = await fetchImpl(`${TRPC}/bounties.addToAlbum`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ json: { bountyId: poidhId, chainId: POIDH_CHAIN_ID, album } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 403) return "refused";
    if (!res.ok) return "unavailable";
    const saved = (await res.json())?.result?.data?.json;
    return saved?.album === album ? "set" : "unavailable";
  } catch {
    return "unavailable";
  }
}
