import type { Hearth } from "@/lib/supabase/types";

// Metadata keys that must never reach a public response (PII / abuse-tracking).
const SENSITIVE_META_KEYS = ["owner_email", "ip_hash"] as const;

// Remove private owner data and sensitive metadata before a Hearth reaches a public
// surface. Keeps the legitimate public metadata (farcaster, image, stars, ...).
export function publicHearth<T extends { metadata: Hearth["metadata"] }>(c: T): Omit<T, "owner_wallet"> {
  const publicRow = { ...c } as T & { owner_wallet?: unknown };
  delete publicRow.owner_wallet;
  const meta = { ...((c.metadata ?? {}) as Record<string, unknown>) };
  for (const k of SENSITIVE_META_KEYS) delete meta[k];
  return { ...publicRow, metadata: meta } as Omit<T, "owner_wallet">;
}

// A backer's public-safe label. Shows a public @handle; wallets, emails, fids, and
// raw ids become "a supporter" so private or raw identifiers are never rendered publicly.
export function maskBacker(id: string): string {
  if (id.startsWith("@")) return id;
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
