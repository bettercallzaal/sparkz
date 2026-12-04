import { getServiceClient } from "@/lib/supabase/server";
import { isPublicReview, PUBLIC_REVIEW_FILTER } from "@/lib/sanitize";
import { hearthLogo } from "@/lib/hearth-logo";
import { withoutBlocked } from "@/lib/moderation";
import { SONGCHAINN_PARTNER, songchainnHearthSlug } from "@/lib/partner-songchainn";

// Torches (research doc 2764, Zaal 4 Dec 2026: "Songchain torch. Is its own sparkz app").
// A Hearth is a project's page; a Torch is an app that runs on Sparkz and carries the fire
// out to its own site. It opens Hearths for its own users through a scoped key, and every
// Hearth it opens carries metadata.partner = <its partner id>.
//
// v1 needs no migration: a Torch is a Hearth marked metadata.kind = "torch". SONGCHAINN's
// own Hearth (songchainnHearthSlug()) is a Torch without the mark, since it is already the
// one partner with a key. Its partner id is "songchainn".
//
// Only public Hearths are listed (no review flag, or approved), as everywhere else; reads
// never throw, so a failed read shows an empty Torch rather than breaking the page.

export const MAX_LIT = 60;

export interface TorchRelative {
  slug: string;
  name: string;
  image: string | null;
}

type Row = { slug: string; name: string; metadata: unknown; owner_fid?: number | null; owner_wallet?: string | null };

/** Is this Hearth a Torch? Marked metadata.kind = "torch", or SONGCHAINN's own Hearth. */
export function isTorch(h: { slug: string; metadata?: unknown }): boolean {
  if (h.slug === songchainnHearthSlug()) return true;
  return (h.metadata as { kind?: unknown } | null | undefined)?.kind === "torch";
}

/**
 * The partner id a Torch's Hearths carry in metadata.partner. SONGCHAINN's is
 * "songchainn" whatever its Hearth's slug; any other Torch uses its own slug.
 */
export function torchPartnerId(h: { slug: string }): string {
  return h.slug === songchainnHearthSlug() ? SONGCHAINN_PARTNER : h.slug;
}

/** The slug of the Torch that lit a Hearth, from its metadata.partner, or null. */
export function litBySlug(metadata: unknown): string | null {
  const partner = (metadata as { partner?: unknown } | null | undefined)?.partner;
  if (typeof partner !== "string" || !/^[a-z0-9-]{1,64}$/.test(partner)) return null;
  return partner === SONGCHAINN_PARTNER ? songchainnHearthSlug() : partner;
}

function relative(row: Row): TorchRelative {
  return { slug: row.slug, name: row.name, image: hearthLogo(row) };
}

/** The public Torch with this slug, or null (missing, pending, or not a Torch). */
export async function loadTorch(slug: string): Promise<TorchRelative | null> {
  try {
    const { data, error } = await getServiceClient()
      .from("hearths")
      .select("slug, name, metadata")
      .eq("slug", slug)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as Row;
    return isPublicReview(row.metadata) && isTorch(row) ? relative(row) : null;
  } catch {
    return null;
  }
}

/** The public Hearths a Torch lit, newest name order, without blocked owners. */
export async function loadLitHearths(partnerId: string, blocked: ReadonlySet<string>): Promise<TorchRelative[]> {
  try {
    const { data, error } = await getServiceClient()
      .from("hearths")
      .select("slug, name, metadata, owner_fid, owner_wallet")
      .eq("metadata->>partner", partnerId)
      .or(PUBLIC_REVIEW_FILTER)
      .order("name", { ascending: true })
      .limit(MAX_LIT);
    if (error || !data) return [];
    // Checked again here: a backend that ignores .or() must not list a pending Hearth.
    return withoutBlocked((data as Row[]).filter((r) => isPublicReview(r.metadata)), blocked).map(relative);
  } catch {
    return [];
  }
}
