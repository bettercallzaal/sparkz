import { ownersWhoBlocked, hiddenFromViewer } from "@/lib/blocked-by-owner";
import type { SessionClaims } from "@/lib/session";

// The owner-blocked-the-viewer gate for a Hearth page and its metadata, in two parts.
//
// 1. The page's own visibility is decided by the exact one-owner lookup (hiddenFromViewer):
//    no list cap, so a viewer with a very long incoming block list still sees their own
//    Hearth and every Hearth whose owner did not block them. A failed exact read counts as
//    hidden (the page answers as for a missing Hearth; a 500 would say the Hearth exists).
//    No admin exception.
// 2. blockedBy is the set of owners who blocked the viewer, for the page's parent and child
//    lists. When that list read fails or overflows, the page stays visible but blockedBy is
//    null, and the page shows NO related Hearths (a related Hearth's owner cannot be
//    cleared, so the lists fail closed).
export type HearthPageGate = { visible: true; blockedBy: Set<string> | null } | { visible: false };

export async function hearthPageGate(
  hearth: { owner_fid?: number | null; owner_wallet?: string | null },
  claims: SessionClaims | null,
): Promise<HearthPageGate> {
  if (await hiddenFromViewer(claims, hearth)) return { visible: false };
  try {
    return { visible: true, blockedBy: await ownersWhoBlocked(claims) };
  } catch (err) {
    console.error("[sparkz:blocked-by-owner]", err);
    return { visible: true, blockedBy: null };
  }
}
