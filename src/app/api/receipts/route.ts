import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { ok, badRequest, serverError } from "@/lib/http";
import { isAdmin, isAdminOrAgent } from "@/lib/auth";
import { hiddenByReview } from "@/lib/hearth-review-gate";
import { sessionClaims } from "@/lib/session";
import { hiddenFromViewerById, privateNoStore } from "@/lib/blocked-by-owner";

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
    if (!hearthId) return privateNoStore(badRequest("hearth_id is required"));

    // The operator console needs the full record (approver, creator, lessons) to
    // audit its own work; the public trail gets the safe subset only. Same endpoint,
    // gated by the admin cookie.
    const columns = isAdminOrAgent(req) ? "*" : PUBLIC_RECEIPT_COLUMNS;

    // A Hearth whose owner blocked the viewer has no public trail for them: the same empty
    // answer as a Hearth with no receipts. No exception for an admin session. An agent token carries no viewer identity, so no block
    // applies to it. A failed block read counts as blocked.
    if (await hiddenFromViewerById(sessionClaims(req), hearthId)) {
      return privateNoStore(ok([]));
    }

    // A pending or rejected Hearth has no public trail: the same empty answer. An agent
    // token keeps its operator read.
    if (!isAdminOrAgent(req) && (await hiddenByReview(sessionClaims(req), isAdmin(req), hearthId))) {
      return privateNoStore(ok([]));
    }

    const supabase = getServiceClient();
    const { data, error } = await supabase
      .from("meme_receipts")
      .select(columns)
      .eq("hearth_id", hearthId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return privateNoStore(ok(data));
  } catch (err) {
    return privateNoStore(serverError(err, "receipts.GET"));
  }
}
