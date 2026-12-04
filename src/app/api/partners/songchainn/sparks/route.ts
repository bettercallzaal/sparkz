import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { badRequest, forbidCrossSite, ok, serverError, zodError } from "@/lib/http";
import { hasSongchainnToken, isSongchainnScoped, partnerSparkSchema } from "@/lib/partner-songchainn";
import type { Spark } from "@/lib/supabase/types";

// POST /api/partners/songchainn/sparks - songchainn.xyz lights a live Spark:
//   on the songchainn Hearth when an artist joins ("<artist> joined SONGCHAINN"), or
//   on an artist Hearth it opened when a song is released.
// Partner token only, and only on SONGCHAINN-scoped Hearths (lib/partner-songchainn.ts).
// Idempotent on external_id, kept in chain_ref.songchainn_id: a retry returns the same Spark.

export async function POST(req: NextRequest) {
  // Issue #381: a browser on another site is refused first, like every mutating route.
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  if (!hasSongchainnToken(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json().catch(() => null);
    const parsed = partnerSparkSchema.safeParse(body);
    if (!parsed.success) return zodError(parsed.error);
    const input = parsed.data;
    const supabase = getServiceClient();

    const { data: hearth, error: hearthError } = await supabase
      .from("hearths")
      .select("id, slug, metadata")
      .eq("slug", input.hearth_slug)
      .maybeSingle();
    if (hearthError) throw hearthError;
    if (!hearth) return badRequest("No Hearth with that slug.");
    const h = hearth as { id: string; slug: string; metadata: unknown };
    if (!isSongchainnScoped(h)) {
      return NextResponse.json({ ok: false, error: "That Hearth is not a SONGCHAINN Hearth." }, { status: 403 });
    }

    const { data: existing, error: readError } = await supabase
      .from("sparks")
      .select("*")
      .eq("hearth_id", h.id)
      .eq("chain_ref->>songchainn_id", input.external_id)
      .maybeSingle();
    if (readError) throw readError;
    if (existing) return ok({ spark: existing as Spark, created: false });

    const { data, error } = await supabase
      .from("sparks")
      .insert({
        hearth_id: h.id,
        kind: input.kind,
        title: input.title,
        body: input.body ?? null,
        status: "live",
        link: input.link,
        chain_ref: { songchainn_id: input.external_id },
        created_by_fid: null,
      })
      .select("*")
      .single();
    if (error) throw error;
    return ok({ spark: data as Spark, created: true }, 201);
  } catch (err) {
    return serverError(err, "partners.songchainn.sparks.POST");
  }
}
