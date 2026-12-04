import { getServiceClient } from "@/lib/supabase/server";
import { publicHearth, PUBLIC_REVIEW_FILTER } from "@/lib/sanitize";
import type { Hearth } from "@/lib/supabase/types";
import { withoutBlocked } from "@/lib/moderation";

// Shared public read of Hearths for the landing surfaces. Server-side, never
// throws (a missing/unreachable DB just renders an empty ecosystem).
//
// `hide` is a set of owner identities to leave out (a viewer's blocks, in either direction).
// It is applied to the raw rows, before owner_wallet is stripped, so a wallet-owned Hearth
// matches too.
export async function loadPublicHearths(hide?: ReadonlySet<string>): Promise<Omit<Hearth, "owner_wallet">[]> {
  try {
    const supabase = getServiceClient();
    const { data, error } = await supabase
      .from("hearths")
      .select("*")
      // Only unreviewed (operator-made) + approved sparks; strip PII defensively.
      .or(PUBLIC_REVIEW_FILTER)
      .order("created_at", { ascending: false });
    // A query error leaves data null WITHOUT throwing, so the catch below never
    // fires - the landing surfaces would silently render an empty ecosystem and
    // hide a real DB outage. Log it (reusing the [sparkz:*] convention from
    // lib/http.ts) while still degrading gracefully to [].
    if (error) console.error("[sparkz:public-hearths]", error);
    return withoutBlocked((data as Hearth[]) ?? [], hide ?? new Set<string>()).map(publicHearth);
  } catch {
    // Fail closed: when the caller passed a block set, an error never shows the list.
    return [];
  }
}
