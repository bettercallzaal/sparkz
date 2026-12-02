import type { Hearth } from "@/lib/supabase/types";

// Metadata keys that must never reach a public response (PII / abuse-tracking).
const SENSITIVE_META_KEYS = ["owner_email", "ip_hash"] as const;

// Strip sensitive metadata from a hearth before it leaves a public surface.
// Keeps the legit public metadata (farcaster, image, stars, ...).
export function publicHearth<T extends { metadata: Hearth["metadata"] }>(c: T): T {
  const meta = { ...((c.metadata ?? {}) as Record<string, unknown>) };
  for (const k of SENSITIVE_META_KEYS) delete meta[k];
  return { ...c, metadata: meta };
}

// A backer's public-safe label when nothing is known about the viewer. Shows a public
// @handle; a wallet is hidden by default (ORD-1176: its owner opens it up in Privacy,
// and lib/profile-privacy-server.ts personLabels applies that); everything else
// (emails, fids, raw ids) becomes "a supporter" so no PII or raw identifier is ever
// rendered publicly.
export function maskBacker(id: string): string {
  if (id.startsWith("@")) return id;
  if (id.startsWith("0x")) return "a Sparkz member";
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
