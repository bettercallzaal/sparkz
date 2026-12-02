import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { ok, badRequest, serverError } from "@/lib/http";
import { isAdminOrAgent } from "@/lib/auth";
import { loadVisibleHearth } from "@/lib/visible-hearth";
import { sessionClaims } from "@/lib/session";

// Public-safe columns of a Meme Receipt. This is a public endpoint, so it must not
// `select("*")`: MemeReceipt also carries internal fields - `approver` (operator
// identity), `creator`, `lessons`, `rewards`, `signal_id`, `chosen_draft_id` - that
// are not for public consumption. The moat trail (content + reach metrics) is; the
// operational internals are not.
const PUBLIC_RECEIPT_COLUMNS =
  "id, hearth_id, why_it_matched, source_assets, parent_meme_id, versions, remixes, " +
  "contributors, reach, referrals, backing_generated, published_at, created_at";

// GET /api/receipts?hearth_id=... - the Meme Receipt trail for a hearth (the moat).
export async function GET(req: NextRequest) {
  try {
    const hearthId = req.nextUrl.searchParams.get("hearth_id");
    if (!hearthId) return badRequest("hearth_id is required");

    // The operator console needs the full record (approver, creator, lessons) to
    // audit its own work; the public trail gets the safe subset only. Same endpoint,
    // gated by the admin cookie.
    const operator = isAdminOrAgent(req);
    const columns = operator ? "*" : PUBLIC_RECEIPT_COLUMNS;
    // A Hearth this viewer may not see answers like an unknown id: no receipts.
    if (!operator && !(await loadVisibleHearth({ id: hearthId }, "id", sessionClaims(req)))) {
      return ok([]);
    }

    const supabase = getServiceClient();
    const { data, error } = await supabase
      .from("meme_receipts")
      .select(columns)
      .eq("hearth_id", hearthId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return ok(data);
  } catch (err) {
    return serverError(err, "receipts.GET");
  }
}
