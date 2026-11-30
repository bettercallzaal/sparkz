import type { Hearth } from "@/lib/supabase/types";
import type { SessionClaims } from "@/lib/session";
import { isAdminAddress, isAdminFid } from "@/lib/admin-identities";

// Metadata keys that must never reach a public response (PII / abuse-tracking).
const SENSITIVE_META_KEYS = ["owner_email", "ip_hash"] as const;

// Strip sensitive metadata from a hearth before it leaves a public surface.
// Keeps the legit public metadata (farcaster, image, stars, ...).
export function publicHearth<T extends { metadata: Hearth["metadata"] }>(c: T): T {
  const meta = { ...((c.metadata ?? {}) as Record<string, unknown>) };
  for (const k of SENSITIVE_META_KEYS) delete meta[k];
  return { ...c, metadata: meta };
}

// A backer's public-safe label. Shows a public @handle or a shortened wallet;
// everything else (emails, fids, raw ids) becomes "a supporter" so no PII or raw
// identifier is ever rendered publicly.
export function maskBacker(id: string): string {
  if (id.startsWith("@")) return id;
  if (id.startsWith("0x") && id.length >= 10) return `${id.slice(0, 6)}...${id.slice(-4)}`;
  return "a supporter";
}

// PostgREST `.or()` filter for public listings: show hearths with no review flag
// (operator-created) OR explicitly approved. Hides both `pending` and `rejected`
// self-serve sparks. Use everywhere a public read lists hearths.
export const PUBLIC_REVIEW_FILTER =
  "metadata->>review.is.null,metadata->>review.eq.approved";

// The same rule for one Hearth already read: public when it has no review flag
// (operator-created) or is approved. Pending and rejected are not public.
export function isPublicReview(metadata: unknown): boolean {
  const review = (metadata as { review?: unknown } | null | undefined)?.review;
  return review === undefined || review === null || review === "approved";
}

// A reviewed Hearth remains public. Otherwise only its owner or an administrator may
// open the direct page; public list endpoints continue to use PUBLIC_REVIEW_FILTER.
export function canViewHearthReview(
  metadata: unknown,
  ownerFid: number | null,
  claims: SessionClaims | null,
): boolean {
  if (isPublicReview(metadata)) return true;
  return (
    (ownerFid !== null && claims?.fid === ownerFid) ||
    isAdminFid(claims?.fid) ||
    isAdminAddress(claims?.address)
  );
}
