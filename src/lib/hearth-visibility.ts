import { isPublicReview } from "@/lib/sanitize";
import type { SessionClaims } from "@/lib/session";
import { ownsHearth } from "@/lib/can-manage";

export function canViewHearth(
  metadata: unknown,
  ownerFid: number | null,
  viewer: SessionClaims | null,
  admin: boolean,
  ownerWallet: string | null = null,
): boolean {
  if (isPublicReview(metadata)) return true;
  return admin || ownsHearth(viewer, ownerFid, ownerWallet);
}
