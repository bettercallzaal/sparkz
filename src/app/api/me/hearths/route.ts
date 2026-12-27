import type { NextRequest } from "next/server";
import { currentHearth } from "@/lib/zao-seed";
import { NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { serverError, zodError } from "@/lib/http";
import { assembleMyHearths } from "@/lib/my-sparkz";
import {
  activityByHearth,
  countMyHearths,
  decorateMyHearths,
  parseMyHearthsQuery,
  viewMyHearths,
  type BackingRow,
} from "@/lib/my-hearths-view";
import { SIGN_IN_MY_HEARTHS, meIdentity, ownedHearths, publicHearthsById } from "../owned";

export const dynamic = "force-dynamic";

// GET /api/me/hearths - the My Hearths tab: Hearths the signed-in person owns or
// contributes to (a boost, backing or collectable they gave; a team sign-up with their
// wallet). Signed out is a 401 with a plain message; the page shows a sign-in prompt.
// team_signups has no fid column, so team rows match a wallet session only.
//
// ?role= (all, owner, backer, team), ?sort= (activity, name) and ?q= (trimmed, at most 80
// characters) are Zod-checked; a bad value is a 400. `data` is the matched, filtered,
// sorted rows; `meta.counts` counts each role after the search and before the role filter.
export async function GET(req: NextRequest) {
  try {
    const me = meIdentity(req);
    if (!me) return NextResponse.json({ ok: false, error: SIGN_IN_MY_HEARTHS }, { status: 401 });

    const sp = req.nextUrl.searchParams;
    const parsed = parseMyHearthsQuery({
      role: sp.get("role") ?? undefined,
      sort: sp.get("sort") ?? undefined,
      q: sp.get("q") ?? undefined,
    });
    if (!parsed.success) return zodError(parsed.error);

    const supabase = getServiceClient();
    const owned = await ownedHearths(me);

    const { data: backings, error: bErr } = await supabase
      .from("hearth_backers")
      .select("hearth_id, created_at")
      .eq("backer_id", me.backerId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (bErr) throw bErr;

    let team: { hearth_id: string; created_at: string }[] = [];
    if (me.address) {
      const { data, error } = await supabase
        .from("team_signups")
        .select("hearth_id, created_at")
        .eq("wallet", me.address)
        .limit(200);
      if (error) throw error;
      team = (data as typeof team) ?? [];
    }

    const backed = (backings as { hearth_id: string; created_at: string }[]) ?? [];
    const ownedIds = new Set(owned.map((h) => h.id));
    const others = await publicHearthsById(
      [...backed, ...team].map((r) => r.hearth_id).filter((id) => !ownedIds.has(id)),
    );

    const rows = assembleMyHearths({ owned, backings: backed, team, hearths: others }).map(currentHearth);

    // Boosts, backers and last activity for every listed Hearth in ONE read, and the bio
    // (the one-line description) in ONE more read, both by the listed ids (no query per
    // row). The bio read selects only id and bio, and only for Hearths already listed
    // above, so it widens no visibility. A failed read is an error, never zero counts.
    const listed = [...owned, ...others];
    const listedIds = listed.map((h) => h.id);
    let backingRows: BackingRow[] = [];
    const bioById = new Map<string, unknown>();
    if (listedIds.length > 0) {
      const [backingRes, bioRes] = await Promise.all([
        supabase.from("hearth_backers").select("hearth_id, backer_id, kind, created_at").in("hearth_id", listedIds),
        supabase.from("hearths").select("id, bio").in("id", listedIds),
      ]);
      if (backingRes.error) throw backingRes.error;
      if (bioRes.error) throw bioRes.error;
      backingRows = (backingRes.data as BackingRow[]) ?? [];
      for (const b of (bioRes.data as { id: string; bio: unknown }[]) ?? []) bioById.set(b.id, b.bio);
    }

    const withBio = listed.map((h) => currentHearth({ ...h, bio: bioById.get(h.id) }));
    const decorated = decorateMyHearths(rows, withBio, activityByHearth(backingRows));
    const { matched, shown } = viewMyHearths(decorated, parsed.data);
    return NextResponse.json({
      ok: true,
      data: shown,
      meta: { counts: countMyHearths(matched), query: parsed.data },
    });
  } catch (err) {
    return serverError(err, "me.hearths.GET");
  }
}
