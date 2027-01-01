import type { NextRequest } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { requireHearthOwner } from "@/lib/auth";
import { allTickets, doorListCsv, loadEvent } from "@/lib/event-tickets";
import { badRequest, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

// GET /api/event-tickets/list?event_id=<uuid> - the door list as a CSV file, for the Hearth's
// owner or a Sparkz admin. Names are personal data, so it is never cached.
export async function GET(req: NextRequest) {
  try {
    const id = z.string().uuid().safeParse(req.nextUrl.searchParams.get("event_id"));
    if (!id.success) return badRequest("event_id is required");
    const sb = getServiceClient();
    const event = await loadEvent(sb, id.data);
    if (!event) return badRequest("event not found");
    const denied = await requireHearthOwner(req, event.hearth_id);
    if (denied) return denied;
    return new Response(doorListCsv(await allTickets(sb, event.id)), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="door-list.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return serverError(err, "event-tickets.list.GET");
  }
}
