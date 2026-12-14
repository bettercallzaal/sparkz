import { getServiceClient } from "@/lib/supabase/server";
import { canViewHearth } from "@/lib/hearth-visibility";
import type { SessionClaims } from "@/lib/session";

// For a public read keyed by hearth_id: true when that Hearth is pending or rejected and the
// viewer is neither its owner nor an admin. The route then answers as for a Hearth with
// nothing on it. A failed read counts as hidden (fail closed). A missing Hearth is not
// hidden here: the route's own answer applies.
export async function hiddenByReview(
  claims: SessionClaims | null,
  admin: boolean,
  hearthId: string,
): Promise<boolean> {
  try {
    const { data, error } = await getServiceClient()
      .from("hearths")
      .select("metadata, owner_fid, owner_wallet")
      .eq("id", hearthId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return false;
    const h = data as { metadata: unknown; owner_fid: number | null; owner_wallet: string | null };
    return !canViewHearth(h.metadata, h.owner_fid, claims, admin, h.owner_wallet);
  } catch (err) {
    console.error("[sparkz:review-gate]", err);
    return true;
  }
}
