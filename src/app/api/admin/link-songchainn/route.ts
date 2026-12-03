import type { NextRequest } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { badRequest, forbidCrossSite, ok, serverError, zodError } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { SONGCHAINN_PARTNER } from "@/lib/partner-songchainn";

const schema = z
  .object({
    slug: z.string().trim().min(1).max(80).regex(/^[a-z0-9-]+$/),
    /** SONGCHAINN's artist id, the key the partner routes look a Hearth up by. */
    artist_id: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/),
  })
  .strict();

// POST /api/admin/link-songchainn - an admin links a Hearth that already exists to a
// SONGCHAINN artist, so the SONGCHAINN mirror updates that Hearth instead of opening a
// second one (iman-afrikah is the first: it predates the mirror).
//
// Admin only. It sets metadata.partner "songchainn" and metadata.songchainn_artist_id and
// changes nothing else: not the owner, the review state or any other field. It refuses a
// Hearth already linked to a different partner or artist, and an artist already linked to
// a different Hearth, so it can never move an artist's Sparks onto someone else's Hearth.
// Linking the same pair again is a no-op.
export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const denied = requireAdmin(req);
    if (denied) return denied;

    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const { slug, artist_id } = parsed.data;
    const supabase = getServiceClient();

    const { data: hearth, error: readError } = await supabase
      .from("hearths")
      .select("id, slug, metadata")
      .eq("slug", slug)
      .maybeSingle();
    if (readError) throw readError;
    if (!hearth) return badRequest("No Hearth with that slug");
    const h = hearth as { id: string; slug: string; metadata: Record<string, unknown> | null };
    const meta = { ...(h.metadata ?? {}) };

    const partner = meta.partner;
    const linkedArtist = meta.songchainn_artist_id;
    if (partner === SONGCHAINN_PARTNER && linkedArtist === artist_id) {
      return ok({ slug: h.slug, artist_id, linked: false });
    }
    if ((partner !== undefined && partner !== null && partner !== SONGCHAINN_PARTNER) || (linkedArtist !== undefined && linkedArtist !== null)) {
      return badRequest("That Hearth is already linked to another partner or artist");
    }

    const { data: holder, error: holderError } = await supabase
      .from("hearths")
      .select("slug")
      .eq("metadata->>partner", SONGCHAINN_PARTNER)
      .eq("metadata->>songchainn_artist_id", artist_id)
      .maybeSingle();
    if (holderError) throw holderError;
    if (holder && (holder as { slug: string }).slug !== h.slug) {
      return badRequest(`That artist is already linked to /c/${(holder as { slug: string }).slug}`);
    }

    meta.partner = SONGCHAINN_PARTNER;
    meta.songchainn_artist_id = artist_id;
    const { error } = await supabase.from("hearths").update({ metadata: meta }).eq("id", h.id);
    if (error) throw error;
    return ok({ slug: h.slug, artist_id, linked: true });
  } catch (err) {
    return serverError(err, "admin.linkSongchainn.POST");
  }
}
