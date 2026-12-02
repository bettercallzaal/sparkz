import { getServiceClient } from "@/lib/supabase/server";
import { isAdminAddress, isAdminFid } from "@/lib/admin-identities";
import { canViewHearth } from "@/lib/hearth-visibility";
import type { SessionClaims } from "@/lib/session";

// One read for every public surface that looks a Hearth up by slug or id: the Hearth page
// head tags, the share image, the Sparks list, the bounties list, the backers list. It
// returns the Hearth only when canViewHearth lets this viewer see it, and null otherwise.
// Null means the same thing whether no Hearth matched or the viewer may not see it, so a
// caller answers both cases the same way.

export type HearthKey = { slug: string } | { id: string };

type Visible = { metadata: unknown; owner_fid: number | null };

// The columns the visibility rule needs are always read, whatever the caller asked for.
function withVisibilityColumns(columns: string): string {
  const cols = columns.split(",").map((c) => c.trim()).filter(Boolean);
  if (cols.includes("*")) return "*";
  for (const need of ["metadata", "owner_fid"]) if (!cols.includes(need)) cols.push(need);
  return cols.join(", ");
}

export function isAdminViewer(viewer: SessionClaims | null): boolean {
  return isAdminFid(viewer?.fid) || isAdminAddress(viewer?.address);
}

export async function loadVisibleHearth<T extends object>(
  key: HearthKey,
  columns: string,
  viewer: SessionClaims | null,
): Promise<(T & Visible) | null> {
  const column = "slug" in key ? "slug" : "id";
  const value = "slug" in key ? key.slug : key.id;
  const { data, error } = await getServiceClient()
    .from("hearths")
    .select(withVisibilityColumns(columns))
    .eq(column, value)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const hearth = data as unknown as T & Visible;
  const ownerFid = hearth.owner_fid == null ? null : Number(hearth.owner_fid);
  return canViewHearth(hearth.metadata, ownerFid, viewer, isAdminViewer(viewer)) ? hearth : null;
}
