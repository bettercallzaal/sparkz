import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { requireHearthOwner } from "@/lib/auth";
import { cancelEventBody, loadEvent } from "@/lib/event-tickets";
import { ok, badRequest, serverError, zodError, forbidCrossSite } from "@/lib/http";

export const dynamic = "force-dynamic";

// POST /api/hearth-events/cancel { event_id } - the Hearth's owner (or an admin) calls an
// event off. It leaves the public list, gives no more tickets and lets nobody in. The
// tickets and the door list stay, so the owner can still see who had one. A second call
// changes nothing.
export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const parsed = cancelEventBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const sb = getServiceClient();
    const event = await loadEvent(sb, parsed.data.event_id);
    if (!event) return badRequest("event not found");
    const denied = await requireHearthOwner(req, event.hearth_id);
    if (denied) return denied;
    const { error } = await sb.from("hearth_events").update({ cancelled_at: new Date().toISOString() }).eq("id", event.id).is("cancelled_at", null);
    if (error) throw error;
    return ok({ cancelled: true });
  } catch (err) {
    return serverError(err, "hearth-events.cancel.POST");
  }
}
