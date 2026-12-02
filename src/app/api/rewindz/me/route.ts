import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { serverError } from "@/lib/http";
import { meIdentity } from "@/app/api/me/owned";
import { parseRewindzPeriod } from "@/lib/rewindz";

export const dynamic = "force-dynamic";

// All queries are scoped to the verified session identity. No identity fields leave this route.
export async function GET(req: NextRequest) {
  const me = meIdentity(req);
  if (!me) return NextResponse.json({ ok: false, error: "Sign in to see your Rewindz" }, { status: 401 });
  const period = parseRewindzPeriod(req.nextUrl.searchParams.get("period"));
  if (!period) return NextResponse.json({ ok: false, error: "Choose 2026 or a month in 2026" }, { status: 400 });
  try {
    const db = getServiceClient();
    const { data, error } = await db.from("hearth_backers").select("hearth_id, created_at")
      .eq("backer_id", me.backerId).eq("kind", "boost")
      .gte("created_at", period.start).lt("created_at", period.end);
    if (error) throw error;
    const boosts = (data ?? []) as { hearth_id: string; created_at: string }[];
    const supported = new Set(boosts.map((row) => row.hearth_id));
    const days = new Set(boosts.map((row) => row.created_at.slice(0, 10)));
    const cards = boosts.length ? [
      { title: "Boosts sent", value: boosts.length, detail: "Your support in this period" },
      { title: "Hearths supported", value: supported.size, detail: "Different Hearths you backed" },
      { title: "Days you showed up", value: days.size, detail: "Days you sent a boost" },
    ] : [];
    return NextResponse.json({ ok: true, period: period.label, cards, empty: cards.length === 0 });
  } catch (err) {
    return serverError(err, "rewindz.me.GET");
  }
}
