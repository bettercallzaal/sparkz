import { getServiceClient } from "@/lib/supabase/server";
import { publicHearth, PUBLIC_REVIEW_FILTER } from "@/lib/sanitize";
import { isListedHearth } from "@/lib/hearth-lifecycle";
import type { Hearth } from "@/lib/supabase/types";

// Shared public read of Hearths for the landing surfaces. Server-side, never
// throws (a missing/unreachable DB just renders an empty ecosystem).
export async function loadPublicHearths(): Promise<Omit<Hearth, "owner_wallet">[]> {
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
    return ((data as Hearth[]) ?? []).filter(isListedHearth).map(publicHearth);
  } catch {
    return [];
  }
}
