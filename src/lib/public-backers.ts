import { backerFid, linkedFids } from "./activity";
import { getProfile } from "./hypersnap";
import { shortAddress } from "./token-spark";

// Zaal, 31 Dec 2026: "Remove the supporter shit", "Let's identify them", and a way to tap a
// backer and "go to their profile". On public surfaces (the Hearth page, the live feed) a
// backer shows by their Farcaster name, or by their short wallet address, with a link.
// Only verified ids are used: the FID or wallet from the signed-in session, or the Farcaster
// sign-in linked to that account. An email, an account id or a typed name is never shown.

export interface PublicBacker {
  label: string;
  href: string | null;
}

export const MEMBER = "A Sparkz member";
const WALLET = /^0x[0-9a-f]{40}$/i;

// Pure: how one backer shows. name: the username read for their verified FID.
export function publicBacker(backerId: string, fid: number | null, name: string | null): PublicBacker {
  if (fid !== null && name) return { label: `@${name}`, href: `https://farcaster.xyz/${encodeURIComponent(name)}` };
  if (WALLET.test(backerId)) return { label: shortAddress(backerId), href: `https://basescan.org/address/${backerId}` };
  if (fid !== null) return { label: `Farcaster member ${fid}`, href: null };
  // A public @handle typed before boosting needed a sign-in. Nobody proved it, so no link.
  if (/^@[^@\s]+$/.test(backerId)) return { label: backerId, href: null };
  return { label: MEMBER, href: null };
}

export async function publicBackers(backerIds: readonly string[]): Promise<Map<string, PublicBacker>> {
  const ids = [...new Set(backerIds)];
  const linked = await linkedFids(ids);
  const fidOf = new Map(ids.map((id) => [id, backerFid(id) ?? linked.get(id) ?? null]));
  const names = new Map<number, string>();
  await Promise.all(
    [...new Set(fidOf.values())].map(async (fid) => {
      if (fid === null) return;
      const p = await getProfile(fid).catch(() => null);
      if (p?.username) names.set(fid, p.username);
    }),
  );
  return new Map(
    ids.map((id) => {
      const fid = fidOf.get(id) ?? null;
      return [id, publicBacker(id, fid, fid === null ? null : names.get(fid) ?? null)];
    }),
  );
}
