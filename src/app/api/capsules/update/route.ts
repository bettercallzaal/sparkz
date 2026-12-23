import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { updateHearthSchema } from "@/lib/validation/schemas";
import { ok, badRequest, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { requireHearthOwner } from "@/lib/auth";
import { sleepTransition, type HearthStatus } from "@/lib/hearth-sleep";
import { applyContext } from "@/lib/hearth-context";
import { EmbedError, resolveMedia, type MediaSnapshot } from "@/lib/embeds/resolve";

// POST /api/capsules/update - the owner (or an admin) edits a Hearth's public
// details: name, bio, about, picture, tags, links and project context (stage, done, needs). Before this there was no way to
// change any of them after creation.
//
// Gate: requireHearthOwner (verified session FID equals owner_fid, or an admin), plus
// the cross-site guard. Only the fields in updateHearthSchema change; the metadata
// merge keeps everything else (review status, self_serve, farcaster link, owner email)
// exactly as it was. Empty strings clear a field.
export async function POST(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;

    const parsed = updateHearthSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const input = parsed.data;

    const denied = await requireHearthOwner(req, input.hearth_id);
    if (denied) return denied;

    const supabase = getServiceClient();
    const { data: hearth, error: readErr } = await supabase
      .from("hearths")
      .select("slug, status, metadata")
      .eq("id", input.hearth_id)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!hearth) return badRequest("hearth not found");

    const meta = { ...((hearth.metadata ?? {}) as Record<string, unknown>) };
    const setOrClear = (key: string, value: string | undefined) => {
      if (value === undefined) return;
      if (value === "") delete meta[key];
      else meta[key] = value;
    };
    setOrClear("about", input.about);
    setOrClear("image", input.image);
    if (input.tags !== undefined) {
      const tags = [...new Set(input.tags)];
      if (tags.length) meta.tags = tags;
      else delete meta.tags;
    }
    applyContext(meta, { stage: input.stage, done: input.done, needs: input.needs });
    if (input.links !== undefined) {
      const links = Object.fromEntries(
        Object.entries(input.links).filter(([, v]) => typeof v === "string" && v !== ""),
      );
      if (Object.keys(links).length) meta.links = links;
      else delete meta.links;
    }

    if (input.media !== undefined) {
      // Resolve each new link once (lib/embeds/resolve.ts: allowlisted player or an Open
      // Graph card, fenced fetch). A link already saved keeps its snapshot, no refetch.
      const saved = Array.isArray(meta.media) ? (meta.media as MediaSnapshot[]) : [];
      const urls = [...new Set(input.media)];
      const media: MediaSnapshot[] = [];
      for (const url of urls) {
        const known = saved.find((m) => m && m.url === url);
        if (known) {
          media.push(known);
          continue;
        }
        try {
          media.push(await resolveMedia(url));
        } catch (err) {
          if (err instanceof EmbedError) return badRequest(`This link can't be added (${err.message}): ${url}`);
          throw err;
        }
      }
      // An old songchainn.xyz link resolves to its songchainn.com address, so two typed links
      // can give one snapshot address; keep the first (the page keys on it).
      const unique = media.filter((m, i) => media.findIndex((x) => x.url === m.url) === i);
      if (unique.length) meta.media = unique;
      else delete meta.media;
    }

    const update: Record<string, unknown> = { metadata: meta };
    if (input.asleep !== undefined) {
      const next = sleepTransition(hearth.status as HearthStatus, meta, input.asleep);
      if (next) {
        update.status = next.status;
        update.metadata = next.metadata;
      }
    }
    if (input.name !== undefined) update.name = input.name;
    if (input.bio !== undefined) update.bio = input.bio === "" ? null : input.bio;

    const { error } = await supabase.from("hearths").update(update).eq("id", input.hearth_id);
    if (error) throw error;

    return ok({ slug: hearth.slug });
  } catch (err) {
    return serverError(err, "hearths.update.POST");
  }
}
