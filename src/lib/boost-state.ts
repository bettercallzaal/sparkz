import type { SessionClaims } from "@/lib/session";

// The ledger key a signed-in backer boosts under: "fid:<n>" for a Farcaster session,
// the lowercased address for a wallet session, "acct:<id>" for an account that signed in
// with Apple, Google, GitHub or email and linked neither (lib/accounts.ts), null when
// signed out. /api/boost writes
// it and the Hearth page reads it, so a boost and the "already boosted" check agree.
export function boosterId(claims: SessionClaims | null): string | null {
  if (claims?.fid) return `fid:${claims.fid}`;
  if (claims?.address) return claims.address;
  if (claims?.accountId) return `acct:${claims.accountId}`;
  return null;
}

// Every ledger key this viewer may already have boosted under. New boosts are written under
// boosterId, but linking a wallet or Farcaster account later changes boosterId (a linked FID
// or wallet wins over acct:<id>), so a boost made before the link sits under the older key.
// Reads and the dedupe check use all of them, so a boost survives linking (ORD-1736).
export function boosterIds(claims: SessionClaims | null): string[] {
  const ids: string[] = [];
  if (claims?.fid) ids.push(`fid:${claims.fid}`);
  if (claims?.address) ids.push(claims.address);
  if (claims?.accountId) ids.push(`acct:${claims.accountId}`);
  return ids;
}

// Has this viewer already boosted? Read from the backers the Hearth page already loads.
export function viewerBoosted(
  backers: { kind: string; backer_id: string }[],
  claims: SessionClaims | null,
): boolean {
  const ids = boosterIds(claims);
  return ids.length > 0 && backers.some((b) => b.kind === "boost" && ids.includes(b.backer_id));
}

export type BoostOutcome =
  | { next: "done"; message: string }
  | { next: "signin" }
  | { next: "error"; message: string };

// What the Boost button does with the /api/boost answer. A duplicate (the route answers
// 200 with deduped: true) lands in the boosted state with a plain line, never silence.
export function boostOutcome(status: number, json: { ok?: boolean; error?: string; data?: { deduped?: boolean } }): BoostOutcome {
  if (json.ok) {
    return json.data?.deduped
      ? { next: "done", message: "You already boosted this Hearth. Once per person." }
      : { next: "done", message: "Boost sent - you're backing the work now." };
  }
  if (status === 401) return { next: "signin" };
  if (status === 409) return { next: "done", message: "You already boosted this Hearth. Once per person." };
  return { next: "error", message: json.error ?? "Could not boost - try again." };
}
