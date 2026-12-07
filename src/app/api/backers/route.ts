import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import "@/lib/adapters/bootstrap";
import { createBackingSchema } from "@/lib/validation/schemas";
import { ok, badRequest, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { getBackingProvider } from "@/lib/adapters/backing-provider";
import { isAdmin, requireAdmin } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase/server";
import { isPublicReview } from "@/lib/sanitize";
import { sessionClaims } from "@/lib/session";
import { hiddenFromViewer, privateNoStore } from "@/lib/blocked-by-owner";

// GET /api/backers?hearth_id=...&provider=ledger - list backings for a hearth.
// Public, but only for a Hearth the public can see: an unknown, pending or rejected
// Hearth answers 404 (admins see all). The records carry no backer identity (see the
// provider's toRecord).
export async function GET(req: NextRequest) {
  try {
    const hearthId = req.nextUrl.searchParams.get("hearth_id");
    if (!hearthId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(hearthId)) {
      return privateNoStore(badRequest("hearth_id is required"));
    }
    const admin = isAdmin(req);
    const { data: hearth, error } = await getServiceClient()
      .from("hearths")
      .select("metadata, owner_fid, owner_wallet")
      .eq("id", hearthId)
      .maybeSingle();
    if (error) throw error;
    // Unknown, hidden (admins see all review states of a Hearth that exists), or owned by someone who blocked the
    // viewer (no exception for admins): the same 404. A failed block read counts as blocked.
    const notFound = !hearth || (!admin && !isPublicReview(hearth.metadata));
    if (notFound || (await hiddenFromViewer(sessionClaims(req), hearth))) {
      return privateNoStore(NextResponse.json({ ok: false, error: "hearth not found" }, { status: 404 }));
    }
    const providerId = req.nextUrl.searchParams.get("provider") ?? "ledger";

    const provider = getBackingProvider(providerId);
    if (!provider) return privateNoStore(badRequest(`unknown backing provider: ${providerId}`));

    const backings = await provider.listBackings(hearthId);
    return privateNoStore(ok(backings));
  } catch (err) {
    return privateNoStore(serverError(err, "backers.GET"));
  }
}

// POST /api/backers - record a pre-token "spark" backing through a provider
// (m1: ledger, off-chain). Provider-agnostic so on-chain rails slot in later.
export async function POST(req: NextRequest) {
  // Defence in depth (issue #381): refuse a cross-site POST with 403 before anything else.
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const denied = requireAdmin(req);
    if (denied) return denied;

    const body = await req.json().catch(() => null);
    const parsed = createBackingSchema.safeParse(body);
    if (!parsed.success) return zodError(parsed.error);
    const input = parsed.data;

    const providerId = input.provider ?? "ledger";
    const provider = getBackingProvider(providerId);
    if (!provider) return badRequest(`unknown backing provider: ${providerId}`);

    const record = await provider.createBacking({
      hearthId: input.hearth_id,
      backerKind: input.backer_kind,
      backerId: input.backer_id,
      kind: input.kind,
      amountOrQty: input.amount_or_qty,
      unit: input.unit,
    });
    return ok(record, 201);
  } catch (err) {
    return serverError(err, "backers.POST");
  }
}
