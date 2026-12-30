import { getServiceClient } from "@/lib/supabase/server";
import { publicHearth, PUBLIC_REVIEW_FILTER, type PublicHearth } from "@/lib/sanitize";
import type { Hearth } from "@/lib/supabase/types";
import { currentHearth } from "@/lib/zao-seed";
import { withoutBlocked } from "@/lib/moderation";
import { cachedPublicRead } from "@/lib/public-cache";

// The public Hearth list, or "unavailable" when it could not be read. An empty list
// means the read worked and there are no public Hearths; a caller shows the two
// differently.
export type PublicHearthsResult =
  | { status: "ok"; hearths: PublicHearth[] }
  | { status: "unavailable"; hearths: [] };

type Read = () => Promise<{ data: unknown; error: unknown }>;

// Exported so a test can pass a recording client and prove the public filter is applied.
export const readPublicHearths = async (
  supabase: Pick<ReturnType<typeof getServiceClient>, "from"> = getServiceClient(),
) => {
  return supabase
    .from("hearths")
    .select("*")
    // Only unreviewed (operator-made) + approved sparks.
    .or(PUBLIC_REVIEW_FILTER)
    .order("created_at", { ascending: false });
};

// Shared between visitors (lib/public-cache.ts). Blocks are applied after, per viewer.
const readHearths: Read = async () => ({
  data: await cachedPublicRead("hearths", async () => {
    const { data, error } = await readPublicHearths();
    if (error) throw error;
    return data;
  }),
  error: null,
});

// Shared public read of Hearths for the landing surfaces. Server-side, never throws.
// A query error (data null, no throw) and a thrown error both come back as
// "unavailable", logged with the [sparkz:*] convention from lib/http.ts.
//
// `hide` is a set of owner identities to leave out (a viewer's blocks, in either direction).
// It is applied to the raw rows, before owner_wallet is stripped, so a wallet-owned Hearth
// matches too. A failed read is "unavailable" and never lists Hearths, so it fails closed.
// `keep` picks Hearths by their stored row (isProjectHearth), before metadata is cut to the public part.
export async function loadPublicHearthsResult(
  read: Read = readHearths,
  hide?: ReadonlySet<string>,
  keep: (h: Hearth) => boolean = () => true,
): Promise<PublicHearthsResult> {
  try {
    const { data, error } = await read();
    if (error) {
      console.error("[sparkz:public-hearths]", error);
      return { status: "unavailable", hearths: [] };
    }
    return { status: "ok", hearths: withoutBlocked((data as Hearth[] | null) ?? [], hide ?? new Set<string>()).filter(keep).map(currentHearth).map(publicHearth) };
  } catch (err) {
    console.error("[sparkz:public-hearths]", err);
    return { status: "unavailable", hearths: [] };
  }
}

// The list alone, empty when unavailable. Kept for the home page until it reads
// loadPublicHearthsResult and shows the unavailable state; new callers use the result.
export async function loadPublicHearths(hide?: ReadonlySet<string>, read: Read = readHearths): Promise<PublicHearth[]> {
  return (await loadPublicHearthsResult(read, hide)).hearths;
}
