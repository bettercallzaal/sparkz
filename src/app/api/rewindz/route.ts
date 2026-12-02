import { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { isPublicReview } from "@/lib/sanitize";
import { parseRewindzPeriod } from "@/lib/rewindz";
import { serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

// Public aggregate only. This endpoint never returns contributor or backer identities.
export async function GET(req: NextRequest) {
  const period = parseRewindzPeriod(req.nextUrl.searchParams.get("period"));
  if (!period) return NextResponse.json({ ok: false, error: "Choose 2026 or a month in 2026" }, { status: 400 });
  try {
    const db = getServiceClient();
    const [hearthResult, boostResult, prResult] = await Promise.all([
      db.from("hearths").select("id, metadata").gte("created_at", period.start).lt("created_at", period.end),
      db.from("hearth_backers").select("hearth_id").eq("kind", "boost").gte("created_at", period.start).lt("created_at", period.end),
      db.from("contribution_records").select("id").gte("merged_at", period.start).lt("merged_at", period.end),
    ]);
    for (const result of [hearthResult, boostResult, prResult]) if (result.error) throw result.error;
    const count = (rows: unknown[] | null) => rows?.length ?? 0;
    const publicHearthCount = (hearthResult.data ?? []).filter((row) => isPublicReview((row as { metadata?: unknown }).metadata)).length;
    // A boost counts only when its Hearth exists and is public, wherever that Hearth was
    // created. Boosts on hidden, pending or missing Hearths stay out of the public total.
    const boosts = (boostResult.data ?? []) as { hearth_id: string | null }[];
    const boostedIds = [...new Set(boosts.map((row) => row.hearth_id).filter((id): id is string => !!id))];
    let publicBoostCount = 0;
    if (boostedIds.length) {
      const boosted = await db.from("hearths").select("id, metadata").in("id", boostedIds);
      if (boosted.error) throw boosted.error;
      const publicIds = new Set(((boosted.data ?? []) as { id: string; metadata?: unknown }[])
        .filter((row) => isPublicReview(row.metadata)).map((row) => row.id));
      publicBoostCount = boosts.filter((row) => row.hearth_id && publicIds.has(row.hearth_id)).length;
    }
    return NextResponse.json({ ok: true, period: period.label, community: {
      hearths: publicHearthCount, boosts: publicBoostCount, mergedPullRequests: count(prResult.data),
    } });
  } catch (err) {
    return serverError(err, "rewindz.community.GET");
  }
}
