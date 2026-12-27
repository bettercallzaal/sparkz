import { getServiceClient } from "@/lib/supabase/server";
import { blockedByHearthOwner } from "@/lib/blocked-by-owner";
import type { Hearth } from "@/lib/supabase/types";
import { currentHearth } from "@/lib/zao-seed";
import type { SessionClaims } from "@/lib/session";

export type OgHearth = Pick<Hearth, "id" | "name" | "type" | "status" | "bio" | "metadata">;

// The Hearth behind an /api/og?slug= card, or null when the route must serve the generic
// card: no such slug, or the Hearth's owner blocked this viewer (the same answer, so the
// card does not say whether the Hearth exists). A failed Hearth or block read throws; the
// route catches it and serves the generic card (fail closed).
export async function loadOgHearth(slug: string, claims: SessionClaims | null): Promise<OgHearth | null> {
  const { data } = await getServiceClient()
    .from("hearths")
    .select("id, name, type, status, bio, metadata, owner_fid, owner_wallet")
    .eq("slug", slug)
    .maybeSingle();
  if (!data) return null;
  const row = currentHearth({ ...(data as OgHearth & { owner_fid: number | null; owner_wallet: string | null }), slug });
  if (await blockedByHearthOwner(claims, row)) return null;
  return { id: row.id, name: row.name, type: row.type, status: row.status, bio: row.bio, metadata: row.metadata };
}
