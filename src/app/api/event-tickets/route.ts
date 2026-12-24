import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { adminGateFor } from "@/lib/admin-gate";
import { canViewHearth } from "@/lib/hearth-visibility";
import { hiddenFromViewer } from "@/lib/blocked-by-owner";
import { claimBody, CLAIM_LIMIT, CLAIM_NETWORK_LIMIT, CLAIM_WINDOW_MS, holderIds, loadEvent } from "@/lib/event-tickets";
import { ok, badRequest, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { memoryLimitHit } from "@/lib/memory-limit";
import { viewerIdentity } from "@/lib/moderation";
import { clientIpHash } from "@/lib/rate-limit";
import { sessionClaims } from "@/lib/session";

export const dynamic = "force-dynamic";
const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status });

// POST /api/event-tickets { event_id, door_name } - claim one free ticket. Any sign-in works,
// no wallet needed. The database function counts and inserts in one locked step.
export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const claims = sessionClaims(req);
    const me = viewerIdentity(claims);
    if (!claims || !me) return fail("Sign in to get your ticket", 401);
    if (
      memoryLimitHit(`event-claim:${me}`, CLAIM_LIMIT, CLAIM_WINDOW_MS) ||
      memoryLimitHit(`event-claim-net:${clientIpHash(req)}`, CLAIM_NETWORK_LIMIT, CLAIM_WINDOW_MS)
    ) {
      return fail("Too many tries. Wait a few minutes and try again.", 429);
    }
    const parsed = claimBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const sb = getServiceClient();
    const event = await loadEvent(sb, parsed.data.event_id);
    if (!event) return badRequest("event not found");
    const { data: hearth, error: hearthErr } = await sb.from("hearths").select("metadata,owner_fid,owner_wallet").eq("id", event.hearth_id).maybeSingle();
    if (hearthErr) throw hearthErr;
    const h = hearth as { metadata: unknown; owner_fid: number | null; owner_wallet: string | null } | null;
    if (!h || !canViewHearth(h.metadata, h.owner_fid, claims, adminGateFor(claims) === "admin", h.owner_wallet)) return badRequest("event not found");
    if (await hiddenFromViewer(claims, h)) return badRequest("event not found");

    // Argument order matters: the Neon client passes these by position.
    const { data, error } = await sb.rpc("claim_event_ticket", { p_event_id: event.id, p_holder_ids: await holderIds(claims), p_door_name: parsed.data.door_name });
    if (error) throw error;
    const result = (data as { outcome: string; ticket_id: string | null }[] | null)?.[0];
    switch (result?.outcome) {
      case "claimed":
        return ok({ ticket_id: result.ticket_id, already: false }, 201);
      case "already":
        return ok({ ticket_id: result.ticket_id, already: true });
      case "full":
        return fail("All the tickets are taken.", 409);
      case "closed":
        return fail("This event is not giving out tickets any more.", 409);
      case "missing":
        return badRequest("event not found");
      default:
        throw new Error("claim_event_ticket gave no outcome");
    }
  } catch (err) {
    return serverError(err, "event-tickets.POST");
  }
}
