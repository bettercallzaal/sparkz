import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { isAdmin, requireHearthOwner } from "@/lib/auth";
import { checkInBody, loadEvent, type EventTicket } from "@/lib/event-tickets";
import { ok, badRequest, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { viewerIdentity } from "@/lib/moderation";
import { sessionClaims } from "@/lib/session";

export const dynamic = "force-dynamic";
const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status });

// POST /api/event-tickets/check-in { event_id, ticket_id } - the Hearth's owner (or a Sparkz
// admin) lets someone in. event_id is the event at this door: a ticket for any other event is refused. The first
// scan checks the ticket in; every later scan says it was used, and when.
export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    if (!viewerIdentity(sessionClaims(req)) && !isAdmin(req)) return fail("Sign in to run the door", 401);
    const parsed = checkInBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const sb = getServiceClient();
    const event = await loadEvent(sb, parsed.data.event_id);
    if (!event) return badRequest("event not found");
    const denied = await requireHearthOwner(req, event.hearth_id);
    if (denied) return denied;
    if (event.cancelled_at) return fail("This event was cancelled.", 409);
    const { data, error } = await sb.from("event_tickets").select("*").eq("id", parsed.data.ticket_id).eq("event_id", event.id).maybeSingle();
    if (error) throw error;
    const ticket = data as EventTicket | null;
    if (!ticket) return badRequest("This ticket is not for this event.");

    // One conditional update: of two scans at the same moment, only one matches the row.
    const { data: updated, error: upErr } = await sb
      .from("event_tickets")
      .update({ checked_in_at: new Date().toISOString() })
      .eq("id", ticket.id)
      .is("checked_in_at", null)
      .select("*");
    if (upErr) throw upErr;
    const row = (updated as EventTicket[] | null)?.[0];
    if (row) return ok({ checked_in: true, door_name: row.door_name, checked_in_at: row.checked_in_at });

    const { data: again, error: againErr } = await sb.from("event_tickets").select("*").eq("id", ticket.id).maybeSingle();
    if (againErr) throw againErr;
    const used = again as EventTicket | null;
    if (!used) return badRequest("ticket not found");
    return ok({ checked_in: false, door_name: used.door_name, checked_in_at: used.checked_in_at });
  } catch (err) {
    return serverError(err, "event-tickets.check-in.POST");
  }
}
