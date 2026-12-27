import type { NextRequest } from "next/server";
import { currentHearth } from "@/lib/zao-seed";
import { NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { serverError, zodError } from "@/lib/http";
import { assembleMySparkz, type BountyChainSummary } from "@/lib/my-sparkz";
import { countMySparkz, filterAndSortMySparkz, parseMySparkzQuery } from "@/lib/my-sparkz-view";
import { readBounty } from "@/lib/poidh/client";
import { SIGN_IN_MY_SPARKZ, meIdentity, ownedHearths, publicHearthsById } from "../owned";

export const dynamic = "force-dynamic";

// GET /api/me/sparkz - the My Sparkz tab (Zaal, 25 Nov 2026: "the sparkz someone owns in
// what hearth they lie in"): the Sparks the signed-in person started or holds, each with
// the Hearth it lives in. Sources and rules are in lib/my-sparkz.ts. Signed out is a 401
// with a plain message; the page shows a sign-in prompt.
//
// ?kind= (all, bounty, boost, event, token, nft, moment) and ?sort= (newest, hearth) are
// Zod-checked; a bad value is a 400. `data` is the filtered, sorted rows; `meta.counts`
// counts every kind before filtering, for the chips.
export async function GET(req: NextRequest) {
  try {
    const me = meIdentity(req);
    if (!me) return NextResponse.json({ ok: false, error: SIGN_IN_MY_SPARKZ }, { status: 401 });

    const sp = req.nextUrl.searchParams;
    const parsed = parseMySparkzQuery({ kind: sp.get("kind") ?? undefined, sort: sp.get("sort") ?? undefined });
    if (!parsed.success) return zodError(parsed.error);

    const supabase = getServiceClient();
    const owned = (await ownedHearths(me)).map(currentHearth);
    const ownedIds = owned.map((h) => h.id);

    type SparkRow = { id: string; hearth_id: string; kind: string; title: string; status?: string; created_at: string };
    let sparks: SparkRow[] = [];
    if (me.fid) {
      const { data, error } = await supabase
        .from("sparks")
        .select("id, hearth_id, kind, title, status, created_at")
        .eq("created_by_fid", me.fid)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      sparks = (data as SparkRow[]) ?? [];
    }

    type BountyRow = { id: string; hearth_id: string; bounty_id: string | number; created_at: string };
    let bounties: BountyRow[] = [];
    if (ownedIds.length > 0) {
      const { data, error } = await supabase
        .from("hearth_bounties")
        .select("id, hearth_id, bounty_id, created_at")
        .in("hearth_id", ownedIds)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      bounties = (data as BountyRow[]) ?? [];
    }

    // Open or closed and the claim count come from Base (lib/poidh/client.ts, cached 60s).
    // Only the newest CHAIN_READS bounties are read, to bound the RPC calls per view; a
    // failed or skipped read shows as "status not readable", never a guessed state.
    const CHAIN_READS = 20;
    const reads = await Promise.allSettled(
      bounties.slice(0, CHAIN_READS).map((b) => readBounty(BigInt(String(b.bounty_id)))),
    );
    const withChain = bounties.map((b, i) => {
      const r = reads[i];
      if (!r || r.status === "rejected") {
        if (r) console.error("[sparkz:me.sparkz.readBounty]", String(b.bounty_id), r.reason);
        return { ...b, chain: null };
      }
      const chain: BountyChainSummary | null = r.value
        ? { name: r.value.name, status: r.value.state.status, claims: r.value.claims.length }
        : null;
      return { ...b, chain };
    });

    const { data: boostRows, error: bErr } = await supabase
      .from("hearth_backers")
      .select("hearth_id, created_at")
      .eq("backer_id", me.backerId)
      .eq("kind", "boost")
      .limit(200);
    if (bErr) throw bErr;
    const boosts = (boostRows as { hearth_id: string; created_at: string }[]) ?? [];

    const own = new Set(ownedIds);
    const others = (await publicHearthsById(
      [...sparks, ...boosts].map((r) => r.hearth_id).filter((id) => !own.has(id)),
    )).map(currentHearth);

    const rows = assembleMySparkz({ owned, sparks, bounties: withChain, boosts, hearths: others });
    return NextResponse.json({
      ok: true,
      data: filterAndSortMySparkz(rows, parsed.data),
      meta: { counts: countMySparkz(rows), query: parsed.data },
    });
  } catch (err) {
    return serverError(err, "me.sparkz.GET");
  }
}
