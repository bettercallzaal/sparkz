import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { forbidCrossSite, ok, serverError, zodError } from "@/lib/http";
import { hasSongchainnToken, SONGCHAINN_PARTNER } from "@/lib/partner-songchainn";
import { partnerTokenSchema, readLaunchFromBase, tokenAttachProblem, type ReadLaunch } from "@/lib/partner-songchainn-token";

// Handler for POST /api/partners/songchainn/token: songchainn.xyz attaches the artist token it launched
// on Clanker V5 to the artist's Hearth (lib/partner-songchainn-token.ts). Partner token only,
// and only on a Hearth SONGCHAINN opened for that artist (metadata.partner +
// songchainn_artist_id), never the SONGCHAINN Hearth or any other.
//
// Base must show the token is a V5 launch whose current creator is the Hearth's owner_wallet.
// It fills an empty token only: a token already on the Hearth, set by anyone, is never
// replaced, so a leaked partner token cannot swap an artist's coin. Repeating the same
// token is a no-op that answers ok.
//
//   { artist_id, token_address } -> { slug, token_address, attached: boolean }

export async function handleAttach(
  req: NextRequest,
  readLaunch: ReadLaunch = readLaunchFromBase,
  client?: Pick<ReturnType<typeof getServiceClient>, "from">,
) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  if (!hasSongchainnToken(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json().catch(() => null);
    const parsed = partnerTokenSchema.safeParse(body);
    if (!parsed.success) return zodError(parsed.error);
    const { artist_id, token_address } = parsed.data;
    const supabase = client ?? getServiceClient();

    const { data, error } = await supabase
      .from("hearths")
      .select("id, slug, owner_wallet, economic_config")
      .eq("metadata->>partner", SONGCHAINN_PARTNER)
      .eq("metadata->>songchainn_artist_id", artist_id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ ok: false, error: "No SONGCHAINN Hearth for that artist." }, { status: 404 });
    const h = data as { id: string; slug: string; owner_wallet: string | null; economic_config: Record<string, unknown> | null };
    const econ = { ...(h.economic_config ?? {}) };

    const current = typeof econ.token_address === "string" ? econ.token_address : null;
    if (current) {
      if (current.toLowerCase() === token_address.toLowerCase()) {
        return ok({ slug: h.slug, token_address: current, attached: false });
      }
      return NextResponse.json({ ok: false, error: "This Hearth already has a different token." }, { status: 409 });
    }

    const problem = tokenAttachProblem(await readLaunch(token_address), h.owner_wallet);
    if (problem) return NextResponse.json({ ok: false, error: problem }, { status: 422 });

    econ.token_address = token_address;
    econ.token_chain = "base";
    econ.token_source = "clanker-v5";
    // Only while still empty, so two racing calls cannot both write.
    const { data: updated, error: upError } = await supabase
      .from("hearths")
      .update({ economic_config: econ })
      .eq("id", h.id)
      .is("economic_config->>token_address", null)
      .select("id")
      .maybeSingle();
    if (upError) throw upError;
    if (!updated) return NextResponse.json({ ok: false, error: "This Hearth's token changed meanwhile." }, { status: 409 });
    return ok({ slug: h.slug, token_address, attached: true });
  } catch (err) {
    return serverError(err, "partners.songchainn.token.POST");
  }
}

