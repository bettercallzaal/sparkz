import { createPublicClient, http, parseAbi } from "viem";
import { base } from "viem/chains";
import { poidhAbi, POIDH_CONTRACT_ADDRESS, poidhBountyUrl, CLAIMS_CAP } from "./abi";
import { bountyState, type BountyState } from "./vote-state";

// Read-only Base client. No private key exists anywhere in this module or this app: every
// write is signed by the user's own wallet in the browser.
const abi = parseAbi(poidhAbi);
const make = () => createPublicClient({ chain: base, transport: http(undefined, { timeout: 8_000, retryCount: 1 }) });
type PublicClient = ReturnType<typeof make>;
let cached: PublicClient | null = null;

// Tests only: swap in a fake chain client.
export function setBaseClientForTests(c: unknown): void {
  cached = c as PublicClient | null;
}

export function baseClient(): PublicClient {
  // The public Base RPC (viem default). A paid RPC would be a new env var: not added without a yes from Zaal.
  cached ??= make();
  return cached;
}

export type ChainClaim = {
  id: string; issuer: string; name: string; description: string; createdAt: number; accepted: boolean;
};
export type ChainBounty = {
  id: string; issuer: string; name: string; description: string; amountWei: string;
  createdAt: number; claimer: string; state: BountyState;
  claims: ChainClaim[]; participants: { address: string; amountWei: string }[];
  url: string;
};

const addr = POIDH_CONTRACT_ADDRESS;

// Every claim on one bounty, newest first, in two kinds of batched read.
//
// There is no length getter, so the ids are found by asking for indexes 0, 1, 2, ... until
// one is past the end. The indexes are asked for through Multicall3, many per call. That
// matters for more than speed: inside one multicall that itself succeeded, a failed index
// is the contract reverting (past the end), not the RPC failing. A plain per-index read
// cannot tell those apart, and a rate limit read as "the end" would silently drop claims.
// If the multicall call itself fails, this throws and the bounty shows as not loaded.
const INDEX_BATCH = 100;
const CLAIM_BATCH = 50; // claim text can be long; keep each call's answer a sane size

async function readAllClaims(bountyId: bigint, client: PublicClient): Promise<ChainClaim[]> {
  const ids: bigint[] = [];
  for (let start = 0; start < CLAIMS_CAP; start += INDEX_BATCH) {
    const results = await client.multicall({
      allowFailure: true,
      contracts: Array.from({ length: INDEX_BATCH }, (_, i) => ({
        address: addr, abi, functionName: "bountyClaims" as const, args: [bountyId, BigInt(start + i)] as const,
      })),
    });
    const end = results.findIndex((r) => r.status !== "success");
    const found = end === -1 ? results : results.slice(0, end);
    // Past the end, every later index must fail too. A success after a failure means the
    // answer cannot be trusted as a list.
    if (end !== -1 && results.slice(end).some((r) => r.status === "success")) {
      throw new Error(`poidh bountyClaims(${bountyId}) answered out of order`);
    }
    for (const r of found) ids.push(r.result as bigint);
    if (end !== -1) break;
  }
  const claims: ChainClaim[] = [];
  for (let start = 0; start < ids.length; start += CLAIM_BATCH) {
    // allowFailure false: a claim whose id the contract just gave us must be readable.
    const rows = await client.multicall({
      allowFailure: false,
      contracts: ids.slice(start, start + CLAIM_BATCH).map((id) => ({
        address: addr, abi, functionName: "claims" as const, args: [id] as const,
      })),
    });
    for (const row of rows) {
      const c = row as readonly [bigint, string, bigint, string, string, string, bigint, boolean];
      claims.push({ id: c[0].toString(), issuer: c[1].toLowerCase(), name: c[4], description: c[5], createdAt: Number(c[6]), accepted: c[7] });
    }
  }
  return claims.reverse(); // index order is oldest first; show newest first, as before
}

// Everything about ONE bounty, read from Base. Claims are all of them (up to CLAIMS_CAP);
// participants are capped at 150.
async function readBountyUncached(id: bigint, client: PublicClient): Promise<ChainBounty | null> {
  const length = (await client.readContract({ address: addr, abi, functionName: "getBountiesLength" })) as bigint;
  if (id >= length) return null;
  const [b, cur, tracker, claims, parts] = await Promise.all([
    client.readContract({ address: addr, abi, functionName: "bounties", args: [id] }),
    client.readContract({ address: addr, abi, functionName: "bountyCurrentVotingClaim", args: [id] }),
    client.readContract({ address: addr, abi, functionName: "bountyVotingTracker", args: [id] }),
    readAllClaims(id, client),
    client.readContract({ address: addr, abi, functionName: "getParticipantsPaged", args: [id, 0n, 150n] }),
  ]);
  const bt = b as readonly [bigint, string, string, string, bigint, string, bigint, bigint];
  const tr = tracker as readonly [bigint, bigint, bigint];
  const [addrs, amts] = parts as readonly [readonly string[], readonly bigint[]];
  const state = bountyState(
    { issuer: bt[1], claimer: bt[5], claimId: bt[7] },
    { currentClaim: cur as bigint, yes: tr[0], no: tr[1], deadline: tr[2] },
    Math.floor(Date.now() / 1000),
  );
  return {
    id: bt[0].toString(), issuer: bt[1].toLowerCase(), name: bt[2], description: bt[3],
    amountWei: bt[4].toString(), claimer: bt[5].toLowerCase(), createdAt: Number(bt[6]), state,
    claims,
    participants: addrs.map((a, i) => ({ address: a.toLowerCase(), amountWei: amts[i].toString() })),
    // The poidh.xyz page id is NOT the on-chain id (see POIDH_BASE_LAST_PRE_V3_BOUNTY).
    url: poidhBountyUrl(id),
  };
}

// A Hearth page view reads every linked bounty (about 6 RPC calls each). Cache each bounty's
// read for 60 seconds per server instance so page views do not hit the public Base RPC every
// time. Only successful reads are cached; a failure is retried on the next view.
const TTL_MS = 60_000;
const MAX_CACHED = 200;
const readCache = new Map<string, { at: number; value: ChainBounty | null }>();

export async function readBounty(id: bigint, client: PublicClient = baseClient()): Promise<ChainBounty | null> {
  const key = id.toString();
  const hit = readCache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = await readBountyUncached(id, client);
  if (readCache.size >= MAX_CACHED) readCache.delete(readCache.keys().next().value as string);
  readCache.set(key, { at: Date.now(), value });
  return value;
}
