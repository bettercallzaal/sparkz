import type { Hearth } from "@/lib/supabase/types";

// The Hearth columns a public surface may show. Everything else on the row, including
// owner_wallet and any column added later, stays on the server until it is named here.
export const PUBLIC_HEARTH_FIELDS = [
  "id",
  "slug",
  "type",
  "name",
  "bio",
  "owner_fid",
  "status",
  "economic_config",
  "metadata",
  "created_at",
  "updated_at",
] as const;

// The metadata keys a public surface may show: the review flag, the logo, the context
// panel (stage, done, needs), the about text, tags and links, and the Farcaster and
// repo stars that the directory reads. Any other key, including one added later, is
// left out until it is named here.
export const PUBLIC_HEARTH_META_KEYS = [
  "review",
  "image",
  "logo_uri",
  "stage",
  "done",
  "needs",
  "about",
  "tags",
  "links",
  "farcaster",
  "stars",
] as const;

// The economic_config keys a public surface may show: what the Hearth page and the
// directory read to say a Hearth has an Empire, a token or an agent. Anything else in it
// (a pending launch transaction, a launch lock and the wallet that holds it, claim
// times, any key added later) stays on the server until it is named here. media_kit is
// reduced to true, since readers only ask whether one exists.
export const PUBLIC_HEARTH_ECONOMIC_KEYS = [
  "empire",
  "empire_id",
  "empire_address",
  "empire_token_type",
  "token",
  "token_address",
  "tokenization_rail",
  "agent",
] as const;

type PublicHearthField = (typeof PUBLIC_HEARTH_FIELDS)[number];

// A Hearth as a public surface sees it.
export type PublicHearth = Pick<Hearth, PublicHearthField>;

// Copy only the named fields and the named metadata keys of a Hearth row. A row read
// with a narrower select keeps only the named fields it has.
export function publicHearth<T extends { metadata: Hearth["metadata"] }>(
  c: T,
): Pick<T, Extract<keyof T, PublicHearthField>> {
  const src = c as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const field of PUBLIC_HEARTH_FIELDS) {
    if (field !== "metadata" && field !== "economic_config" && Object.prototype.hasOwnProperty.call(src, field)) out[field] = src[field];
  }
  const meta = (c.metadata && typeof c.metadata === "object" ? c.metadata : {}) as Record<string, unknown>;
  const publicMeta: Record<string, unknown> = {};
  for (const key of PUBLIC_HEARTH_META_KEYS) {
    if (Object.prototype.hasOwnProperty.call(meta, key)) publicMeta[key] = meta[key];
  }
  out.metadata = publicMeta;
  if (Object.prototype.hasOwnProperty.call(src, "economic_config")) {
    const raw = src.economic_config;
    const econ = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const publicEcon: Record<string, unknown> = {};
    for (const key of PUBLIC_HEARTH_ECONOMIC_KEYS) {
      if (Object.prototype.hasOwnProperty.call(econ, key)) publicEcon[key] = econ[key];
    }
    if (econ.media_kit) publicEcon.media_kit = true;
    out.economic_config = publicEcon;
  }
  return out as Pick<T, Extract<keyof T, PublicHearthField>>;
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
