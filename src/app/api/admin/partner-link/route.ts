import type { NextRequest } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { ok, badRequest, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { SONGCHAINN_PARTNER } from "@/lib/partner-songchainn";

const schema = z
  .object({
    slug: z.string().min(1).max(80).regex(/^[a-z0-9-]+$/),
    artist_id: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/),
  })
  .strict();

// POST /api/admin/partner-link - link an EXISTING Hearth to its SONGCHAINN artist, so the
// partner route (POST /api/partners/songchainn/hearths) finds and reuses it instead of
// opening a duplicate (first use: IMan's iman-afrikah, artist 3). Admin only. Sets
// metadata.partner = "songchainn" and metadata.songchainn_artist_id; every other key stays.
// Refuses when another Hearth already holds that artist, or this Hearth is linked to a
// different artist, so a link is never silently moved.
export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const denied = requireAdmin(req);
    if (denied) return denied;
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const { slug, artist_id } = parsed.data;
    const db = getServiceClient();

    const { data: hearth, error: readError } = await db.from("hearths").select("id, slug, metadata").eq("slug", slug).maybeSingle();
    if (readError) throw readError;
    if (!hearth) return badRequest("No Hearth with that slug.");
    const h = hearth as { id: string; slug: string; metadata: Record<string, unknown> | null };
    const meta = { ...(h.metadata ?? {}) };
    if (meta.songchainn_artist_id !== undefined && String(meta.songchainn_artist_id) !== artist_id) {
      return badRequest("That Hearth is already linked to a different SONGCHAINN artist.");
    }

    const { data: holder, error: holderError } = await db
      .from("hearths")
      .select("id, slug")
      .eq("metadata->>partner", SONGCHAINN_PARTNER)
      .eq("metadata->>songchainn_artist_id", artist_id)
      .maybeSingle();
    if (holderError) throw holderError;
    if (holder && (holder as { id: string }).id !== h.id) {
      return badRequest(`SONGCHAINN artist ${artist_id} is already linked to /c/${(holder as { slug: string }).slug}.`);
    }

    meta.partner = SONGCHAINN_PARTNER;
    meta.songchainn_artist_id = artist_id;
    const { error } = await db.from("hearths").update({ metadata: meta }).eq("id", h.id);
    if (error) throw error;
    return ok({ slug: h.slug, partner: SONGCHAINN_PARTNER, songchainn_artist_id: artist_id });
  } catch (err) {
    return serverError(err, "admin.partnerLink.POST");
  }
}
