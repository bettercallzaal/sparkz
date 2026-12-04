import { getServiceClient } from "@/lib/supabase/server";
import { publicHearth, PUBLIC_REVIEW_FILTER, type PublicHearth } from "@/lib/sanitize";
import type { Hearth } from "@/lib/supabase/types";

// The public Hearth list, or "unavailable" when it could not be read. An empty list
// means the read worked and there are no public Hearths; a caller shows the two
// differently.
export type PublicHearthsResult =
  | { status: "ok"; hearths: PublicHearth[] }
  | { status: "unavailable"; hearths: [] };

type Read = () => Promise<{ data: unknown; error: unknown }>;

const readHearths: Read = async () => {
  const supabase = getServiceClient();
  return supabase
    .from("hearths")
    .select("*")
    // Only unreviewed (operator-made) + approved sparks.
    .or(PUBLIC_REVIEW_FILTER)
    .order("created_at", { ascending: false });
};

// Shared public read of Hearths for the landing surfaces. Server-side, never throws.
// A query error (data null, no throw) and a thrown error both come back as
// "unavailable", logged with the [sparkz:*] convention from lib/http.ts.
export async function loadPublicHearthsResult(read: Read = readHearths): Promise<PublicHearthsResult> {
  try {
    const { data, error } = await read();
    if (error) {
      console.error("[sparkz:public-hearths]", error);
      return { status: "unavailable", hearths: [] };
    }
    return { status: "ok", hearths: ((data as Hearth[] | null) ?? []).map(publicHearth) };
  } catch (err) {
    console.error("[sparkz:public-hearths]", err);
    return { status: "unavailable", hearths: [] };
  }
}

// The list alone, empty when unavailable. Kept for the home page until it reads
// loadPublicHearthsResult and shows the unavailable state; new callers use the result.
export async function loadPublicHearths(read: Read = readHearths): Promise<PublicHearth[]> {
  return (await loadPublicHearthsResult(read)).hearths;
}
