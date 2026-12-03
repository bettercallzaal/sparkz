import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { badRequest, forbidCrossSite, ok, serverError, zodError } from "@/lib/http";
import { hasSongchainnToken, partnerHearthSchema, SONGCHAINN_PARTNER, zaoMusicHearthSlug } from "@/lib/partner-songchainn";

// POST /api/partners/songchainn/hearths - songchainn.xyz opens a creator Hearth for an
// artist it verified. Partner token only (lib/partner-songchainn.ts), never a session.
//
// Idempotent on artist_id: a second call returns the Hearth the first one made. It may
// fill in a missing owner_wallet, picture or bio, but never replaces an owner already set,
// so a leaked token cannot take a Hearth from its artist.
// New Hearths open as review "pending": hidden from the public lists until an admin
// approves them (Zaal approves who opens a Hearth), visible to their owner.
//
// collective "zao-music" puts the Hearth under the ZAO Music parent Hearth (doc 2759,
// parent_hearth_id from migration 0020). It only fills an empty parent: one an admin set
// or cleared by hand is never overwritten. No parent Hearth yet means no link, not an error.

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

async function collectiveParentId(
  supabase: ReturnType<typeof getServiceClient>,
  collective: "zao-music" | undefined,
): Promise<string | null> {
  if (collective !== "zao-music") return null;
  const { data, error } = await supabase.from("hearths").select("id").eq("slug", zaoMusicHearthSlug()).maybeSingle();
  if (error) throw error;
  return (data as { id: string } | null)?.id ?? null;
}

async function uniqueSlug(supabase: ReturnType<typeof getServiceClient>, base: string): Promise<string> {
  for (let n = 0; n < 50; n++) {
    const candidate = n === 0 ? base : `${base}-${n + 1}`;
    const { data, error } = await supabase.from("hearths").select("id").eq("slug", candidate).maybeSingle();
    if (error) throw error;
    if (!data) return candidate;
  }
  throw new Error("could not find a free slug");
}

export async function POST(req: NextRequest) {
  // Issue #381: a browser on another site is refused first, like every mutating route.
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  // Server to server: a token, no cookie. Checked before the body or the database.
  if (!hasSongchainnToken(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json().catch(() => null);
    const parsed = partnerHearthSchema.safeParse(body);
    if (!parsed.success) return zodError(parsed.error);
    const input = parsed.data;
    const supabase = getServiceClient();
    const parentId = await collectiveParentId(supabase, input.collective);

    const { data: existing, error: readError } = await supabase
      .from("hearths")
      // parent_hearth_id is read only when there is a parent to set, so the route keeps
      // working on a database that has not had migration 0020 yet.
      .select(parentId ? "id, slug, owner_wallet, metadata, bio, parent_hearth_id" : "id, slug, owner_wallet, metadata, bio")
      .eq("metadata->>partner", SONGCHAINN_PARTNER)
      .eq("metadata->>songchainn_artist_id", input.artist_id)
      .maybeSingle();
    // A failed read must not read as "no Hearth yet", or a retry makes a second one.
    if (readError) throw readError;

    if (existing) {
      const h = existing as unknown as {
        id: string;
        slug: string;
        owner_wallet: string | null;
        metadata: Record<string, unknown> | null;
        bio: string | null;
        parent_hearth_id?: string | null;
      };
      const metadata = { ...(h.metadata ?? {}) };
      const patch: Record<string, unknown> = {};
      if (!h.owner_wallet && input.owner_wallet) patch.owner_wallet = input.owner_wallet;
      if (!h.bio && input.bio) patch.bio = input.bio;
      if (!h.parent_hearth_id && parentId && parentId !== h.id) patch.parent_hearth_id = parentId;
      if (!metadata.image && input.image) {
        metadata.image = input.image;
        patch.metadata = metadata;
      }
      if (Object.keys(patch).length > 0) {
        const { error } = await supabase.from("hearths").update(patch).eq("id", h.id);
        if (error) throw error;
      }
      const parent = (patch.parent_hearth_id as string | undefined) ?? h.parent_hearth_id ?? null;
      return ok({ id: h.id, slug: h.slug, created: false, parent_hearth_id: parent });
    }

    const base = slugify(input.name);
    if (!base) return badRequest("Please use a name with some letters or numbers.");
    const slug = await uniqueSlug(supabase, base);

    const { data, error } = await supabase
      .from("hearths")
      .insert({
        slug,
        type: "creator",
        name: input.name,
        bio: input.bio ?? null,
        status: "spark",
        owner_fid: null,
        owner_wallet: input.owner_wallet ?? null,
        ...(parentId ? { parent_hearth_id: parentId } : {}),
        metadata: {
          partner: SONGCHAINN_PARTNER,
          songchainn_artist_id: input.artist_id,
          review: "pending",
          self_serve: false,
          ...(input.image ? { image: input.image } : {}),
          links: { website: input.link },
        },
      })
      .select("id, slug")
      .single();
    if (error) throw error;
    return ok({ id: data.id as string, slug: data.slug as string, created: true, parent_hearth_id: parentId }, 201);
  } catch (err) {
    return serverError(err, "partners.songchainn.hearths.POST");
  }
}
