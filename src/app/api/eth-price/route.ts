import { NextResponse } from "next/server";
import { fetchEthUsd } from "@/lib/eth-usd";

// GET /api/eth-price - the current ETH to USD price for display next to a bounty reward.
// Public, no key, no user data. Cached for a minute at the edge so the form never hammers the
// upstream. On failure it answers 200 with usd:null: the form hides the USD and carries on.
export async function GET() {
  const usd = await fetchEthUsd();
  return NextResponse.json(
    { ok: true, data: { usd } },
    { headers: { "cache-control": usd === null ? "no-store" : "public, s-maxage=60, stale-while-revalidate=120" } },
  );
}
