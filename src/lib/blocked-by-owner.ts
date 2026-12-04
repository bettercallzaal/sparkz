import { getServiceClient } from "@/lib/supabase/server";
import { hearthOwnerIdentity } from "@/lib/moderation";
import type { SessionClaims } from "@/lib/session";

// The other direction of a block (user_blocks, migration 0009). blocks-server.ts answers
// "whose Hearths did THIS viewer block"; this file answers "which Hearth owners blocked
// THIS viewer". A Hearth whose owner blocked the viewer is hidden from that viewer on
// every read route, with the same answer as a Hearth that does not exist (no existence
// leak, nothing of the owner shown).
//
// Unlike blocks-server.ts (a courtesy filter that fails open), this is a privacy gate and
// FAILS CLOSED: a failed or oversized read throws, so the route answers 500 (or the
// generic card / default title) and never shows the Hearth.
//
// Known limit: a signed-out visitor has no identity to match, so an owner's block cannot
// hide the Hearth from them. A block is keyed by the identity the Hearth owner saw.

// 500, not 1000: PostgREST caps a response at 1000 rows by default, so asking for 1001 could
// come back as a silent 1000 and read as "not too long". 501 never reaches that cap.
const MAX_BLOCKERS = 500;

// Every identity this session answers to, so a block placed on any of them applies. The
// FID, the wallet and a linked account can all be set on one session.
export function viewerIdentities(claims: SessionClaims | null): string[] {
  if (!claims) return [];
  const ids = new Set<string>();
  if (claims.fid) ids.add(`fid:${claims.fid}`);
  if (claims.address) ids.add(claims.address.toLowerCase());
  if (claims.accountId) ids.add(`acct:${claims.accountId}`);
  return [...ids];
}

// The identities of every owner who blocked this viewer. Empty for a signed-out viewer.
// Throws on a failed read, and when the list is longer than we read (a truncated list
// would silently show a Hearth the viewer must not see).
export async function ownersWhoBlocked(claims: SessionClaims | null): Promise<Set<string>> {
  const me = viewerIdentities(claims);
  if (me.length === 0) return new Set();
  const { data, error } = await getServiceClient()
    .from("user_blocks")
    .select("blocker_id")
    .in("blocked_id", me)
    .limit(MAX_BLOCKERS + 1);
  if (error) throw new Error(`blocked-by-owner read failed: ${error.message}`);
  const rows = (data as { blocker_id: string }[]) ?? [];
  if (rows.length > MAX_BLOCKERS) throw new Error("blocked-by-owner list too long to read safely");
  return new Set(rows.map((r) => r.blocker_id));
}

// True when this one owner identity (e.g. "fid:123") blocked the viewer. An exact lookup
// (no list cap), so a long incoming-block list cannot make a single-owner route fail.
// Throws on a failed read.
export async function ownerBlockedViewer(claims: SessionClaims | null, ownerIdentity: string): Promise<boolean> {
  const me = viewerIdentities(claims);
  if (me.length === 0) return false;
  const { data, error } = await getServiceClient()
    .from("user_blocks")
    .select("id")
    .eq("blocker_id", ownerIdentity)
    .in("blocked_id", me)
    .limit(1);
  if (error) throw new Error(`blocked-by-owner read failed: ${error.message}`);
  return ((data as unknown[]) ?? []).length > 0;
}

// True when this one Hearth's owner blocked the viewer. An ownerless Hearth cannot block
// anyone. Throws on a failed read.
export async function blockedByHearthOwner(
  claims: SessionClaims | null,
  hearth: { owner_fid?: number | null; owner_wallet?: string | null },
): Promise<boolean> {
  const owner = hearthOwnerIdentity(hearth);
  if (!owner) return false;
  return ownerBlockedViewer(claims, owner);
}

// Same, for a route keyed by hearth_id. A missing Hearth is "not blocked": the route's own
// not-found answer applies. Throws on a failed read.
export async function blockedByHearthOwnerId(claims: SessionClaims | null, hearthId: string): Promise<boolean> {
  if (viewerIdentities(claims).length === 0) return false;
  const { data, error } = await getServiceClient()
    .from("hearths")
    .select("owner_fid, owner_wallet")
    .eq("id", hearthId)
    .maybeSingle();
  if (error) throw new Error(`blocked-by-owner hearth read failed: ${error.message}`);
  if (!data) return false;
  return blockedByHearthOwner(claims, data as { owner_fid: number | null; owner_wallet: string | null });
}

// Answers that depend on who is asking must never sit in a shared cache (CDN, proxy).
export function privateNoStore<T extends Response>(res: T): T {
  res.headers.set("Cache-Control", "private, no-store");
  const vary = res.headers.get("Vary");
  if (!vary || !/(^|,)\s*(cookie|\*)\s*(,|$)/i.test(vary)) res.headers.set("Vary", vary ? `${vary}, Cookie` : "Cookie");
  return res;
}

export const PRIVATE_NO_STORE_HEADERS = { "Cache-Control": "private, no-store", Vary: "Cookie" } as const;

// A viewer-set union: the Hearth owners the viewer blocked plus the owners who blocked them.
export function unionSets(a: ReadonlySet<string>, b: ReadonlySet<string>): Set<string> {
  return new Set([...a, ...b]);
}

// For a route keyed by one Hearth (slug or id): the block check that never tells a failed
// lookup apart from a hidden Hearth. A failed read is logged and counts as blocked, so the
// route gives the missing-Hearth answer (still fail closed, and no 500 that would say the
// Hearth exists).
export async function hiddenFromViewer(
  claims: SessionClaims | null,
  hearth: { owner_fid?: number | null; owner_wallet?: string | null },
): Promise<boolean> {
  try {
    return await blockedByHearthOwner(claims, hearth);
  } catch (err) {
    console.error("[sparkz:blocked-by-owner]", err);
    return true;
  }
}

export async function hiddenFromViewerById(claims: SessionClaims | null, hearthId: string): Promise<boolean> {
  try {
    return await blockedByHearthOwnerId(claims, hearthId);
  } catch (err) {
    console.error("[sparkz:blocked-by-owner]", err);
    return true;
  }
}
