import { ownersWhoBlocked } from "@/lib/blocked-by-owner";
import { isBlockedHearth } from "@/lib/moderation";
import type { SessionClaims } from "@/lib/session";

// The owner-blocked-the-viewer gate for a Hearth page and its metadata. Not visible when the
// Hearth's owner blocked the viewer, and also when the block read fails: the page then
// answers as for a missing Hearth (a 500 would say the Hearth exists). No admin exception.
// When visible, blockedBy is the set of owners who blocked the viewer, for the page's
// parent and child lists.
export type HearthPageGate = { visible: true; blockedBy: Set<string> } | { visible: false };

export async function hearthPageGate(
  hearth: { owner_fid?: number | null; owner_wallet?: string | null },
  claims: SessionClaims | null,
): Promise<HearthPageGate> {
  try {
    const blockedBy = await ownersWhoBlocked(claims);
    return isBlockedHearth(hearth, blockedBy) ? { visible: false } : { visible: true, blockedBy };
  } catch (err) {
    console.error("[sparkz:blocked-by-owner]", err);
    return { visible: false };
  }
}
