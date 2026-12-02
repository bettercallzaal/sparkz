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
      db.from("hearth_backers").select("id").eq("kind", "boost").gte("created_at", period.start).lt("created_at", period.end),
      db.from("contribution_records").select("id").gte("merged_at", period.start).lt("merged_at", period.end),
    ]);
    for (const result of [hearthResult, boostResult, prResult]) if (result.error) throw result.error;
    const count = (rows: unknown[] | null) => rows?.length ?? 0;
    const publicHearthCount = (hearthResult.data ?? []).filter((row) => isPublicReview((row as { metadata?: unknown }).metadata)).length;
    return NextResponse.json({ ok: true, period: period.label, community: {
      hearths: publicHearthCount, boosts: count(boostResult.data), mergedPullRequests: count(prResult.data),
    } });
  } catch (err) {
    return serverError(err, "rewindz.community.GET");
  }
}
