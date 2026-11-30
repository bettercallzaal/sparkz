import { isPublicReview } from "@/lib/sanitize";
import type { SessionClaims } from "@/lib/session";

export function canViewHearth(
  metadata: unknown,
  ownerFid: number | null,
  viewer: SessionClaims | null,
  admin: boolean,
): boolean {
  if (isPublicReview(metadata)) return true;
  return admin || (ownerFid !== null && viewer?.fid === ownerFid);
}
