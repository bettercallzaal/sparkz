import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { createSparkSchema } from "@/lib/validation/schemas";
import { ok, badRequest, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { isAdmin } from "@/lib/auth";
import { sessionFid } from "@/lib/session";
import { NextResponse } from "next/server";
import type { Hearth } from "@/lib/supabase/types";

// POST /api/capsules/create-spark - administrator-only Hearth creation.
// Deliberately narrow and constrained: an administrator may set name/bio/type/email.
// The server owns the slug, forces status='spark', and marks the row non-self-serve. No
// economic_config, no arbitrary metadata.
//
// The public self-serve creation path is closed.
export async function POST(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;

    if (!isAdmin(req)) {
      return NextResponse.json({ ok: false, error: "Only administrators can create Hearths" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const parsed = createSparkSchema.safeParse(body);
    if (!parsed.success) return zodError(parsed.error);
    const input = parsed.data;

    // Ownership comes ONLY from the verified session (lib/session.ts). A body
    // owner_fid is a hint from the client: it must match the session, or the request
    // is refused, so nobody can create a Hearth "owned" by someone else's FID.
    const verifiedFid = sessionFid(req);
    if (input.owner_fid && input.owner_fid !== verifiedFid) {
      return NextResponse.json(
        { ok: false, error: "Sign in with Farcaster again to create a spark as this account" },
        { status: 401 },
      );
    }
    const ownerFid = verifiedFid ?? null;

    const supabase = getServiceClient();

    const base = slugify(input.name);
    if (!base) return badRequest("Please use a name with some letters or numbers.");
    const slug = await uniqueSlug(supabase, base);


    // Farcaster identity of the owner, when the administrator creates on their behalf.
    const fc =
      ownerFid || input.fc_username || input.fc_channel
        ? {
            fid: ownerFid,
            username: input.fc_username ?? null,
            channel: input.fc_channel ?? null,
          }
        : undefined;

    const { data: hearth, error } = await supabase
      .from("hearths")
      .insert({
        slug,
        type: input.type,
        name: input.name.trim(),
        bio: input.bio?.trim() || null,
        status: "spark",
        owner_fid: ownerFid,
        metadata: {
          self_serve: false,
          owner_email: input.email ?? null,
          review: input.review ?? "approved",
          ...(fc ? { farcaster: fc } : {}),
        },
      })
      .select("id, slug")
      .single();
    if (error) throw error;
    const created = hearth as Pick<Hearth, "id" | "slug">;

    // A fresh spark starts with real, honest counts: 0 backers, 0 boosts, 0 receipts.
    // We do NOT seed a self-boost from the owner - that reads as "a supporter backed
    // this" on the Hearth and in the activity feed when nobody actually has. The
    // empty state ("No backers yet. Be the first") carries the moment instead.

    return ok({ slug: created.slug }, 201);
  } catch (err) {
    return serverError(err, "create-spark.POST");
  }
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

// Append -2, -3, ... until the slug is free.
async function uniqueSlug(
  supabase: ReturnType<typeof getServiceClient>,
  base: string,
): Promise<string> {
  for (let n = 0; n < 50; n++) {
    const candidate = n === 0 ? base : `${base}-${n + 1}`;
    const { data, error } = await supabase
      .from("hearths")
      .select("id")
      .eq("slug", candidate)
      .maybeSingle();
    // A failed read must not read as "this slug is free".
    if (error) throw error;
    if (!data) return candidate;
  }
  // Extremely unlikely fallback.
  return `${base}-${Date.now().toString(36)}`;
}
