import type { NextRequest } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { requireHearthOwner } from "@/lib/auth";
import { adminGateFor } from "@/lib/admin-gate";
import { canViewHearth } from "@/lib/hearth-visibility";
import { hiddenFromViewer, privateNoStore } from "@/lib/blocked-by-owner";
import { createEventBody, openEvents } from "@/lib/event-tickets";
import { ok, badRequest, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { viewerIdentity } from "@/lib/moderation";
import { sessionClaims } from "@/lib/session";

export const dynamic = "force-dynamic";

// GET /api/hearth-events?hearth_id=<uuid> - open events and how many tickets are left.
export async function GET(req: NextRequest) {
  try {
    const hid = z.string().uuid().safeParse(req.nextUrl.searchParams.get("hearth_id"));
    if (!hid.success) return badRequest("hearth_id is required");
    const sb = getServiceClient();
    const { data, error } = await sb.from("hearths").select("id,metadata,owner_fid,owner_wallet").eq("id", hid.data).maybeSingle();
    if (error) throw error;
    const h = data as { id: string; metadata: unknown; owner_fid: number | null; owner_wallet: string | null } | null;
    const claims = sessionClaims(req);
    if (!h || !canViewHearth(h.metadata, h.owner_fid, claims, adminGateFor(claims) === "admin", h.owner_wallet)) return badRequest("hearth not found");
    if (await hiddenFromViewer(claims, h)) return badRequest("hearth not found");
    return privateNoStore(ok({ events: await openEvents(sb, h.id, new Date()) }));
  } catch (err) {
    return serverError(err, "hearth-events.GET");
  }
}

// POST /api/hearth-events - the Hearth's owner (or an admin) sets up a free event.
export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const parsed = createEventBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const denied = await requireHearthOwner(req, parsed.data.hearth_id);
    if (denied) return denied;
    if (Date.parse(parsed.data.ends_at) <= Date.now()) return badRequest("The event is already over");
    const sb = getServiceClient();
    // An admin passes the owner check without a lookup, so a wrong id is caught here.
    const { data: hearth, error: hearthErr } = await sb.from("hearths").select("id").eq("id", parsed.data.hearth_id).maybeSingle();
    if (hearthErr) throw hearthErr;
    if (!hearth) return badRequest("hearth not found");
    const { data, error } = await sb
      .from("hearth_events")
      .insert({
        ...parsed.data,
        hat_id: parsed.data.hat_id ?? null,
        hat_chain_id: parsed.data.hat_chain_id ?? null,
        cancelled_at: null,
        created_by: viewerIdentity(sessionClaims(req)) ?? "operator",
      })
      .select("id")
      .single();
    if (error) throw error;
    return ok({ event_id: (data as { id: string }).id }, 201);
  } catch (err) {
    return serverError(err, "hearth-events.POST");
  }
}
