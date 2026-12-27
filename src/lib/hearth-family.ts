import { getServiceClient } from "@/lib/supabase/server";
import { isPublicReview, PUBLIC_REVIEW_FILTER } from "@/lib/sanitize";
import { hearthLogo } from "@/lib/hearth-logo";
import { currentHearth } from "@/lib/zao-seed";
import { withoutBlocked } from "@/lib/moderation";

// A Hearth's family: the parent it sits under and the Hearths under it (parent_hearth_id,
// migration 0020). The ZAO Music collective is the first parent (doc 2759): its artists'
// Hearths sit under it.
//
// Only public Hearths are shown either way (no review flag, or approved): a pending artist
// Hearth does not appear on its parent's page, and a pending parent is not linked from its
// children. Never throws: a failed read shows no family rather than breaking the page.

export interface HearthRelative {
  slug: string;
  name: string;
  image: string | null;
}

const MAX_CHILDREN = 60;

type Row = { slug: string; name: string; metadata: unknown; owner_fid?: number | null; owner_wallet?: string | null };

function relative(row: Row): HearthRelative {
  return { slug: row.slug, name: currentHearth(row).name, image: hearthLogo(row) };
}

export async function loadParent(
  parentId: string | null | undefined,
  blocked: ReadonlySet<string> = new Set(),
): Promise<HearthRelative | null> {
  if (!parentId) return null;
  try {
    const { data, error } = await getServiceClient()
      .from("hearths")
      .select("slug, name, metadata, owner_fid, owner_wallet")
      .eq("id", parentId)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as Row;
    return isPublicReview(row.metadata) && withoutBlocked([row], blocked).length === 1 ? relative(row) : null;
  } catch {
    return null;
  }
}

// Hearths whose owner the viewer blocked are left out, like everywhere else they are listed.
// Owner fields are read for that check only and never returned.
export async function loadChildren(hearthId: string, blocked: ReadonlySet<string>): Promise<HearthRelative[]> {
  try {
    const { data, error } = await getServiceClient()
      .from("hearths")
      .select("slug, name, metadata, owner_fid, owner_wallet")
      .eq("parent_hearth_id", hearthId)
      .or(PUBLIC_REVIEW_FILTER)
      .order("name", { ascending: true })
      .limit(MAX_CHILDREN);
    if (error || !data) return [];
    // The filter already ran in the query; checking again keeps a backend that ignores
    // .or() (or a future edit that drops it) from listing a pending Hearth.
    return withoutBlocked((data as Row[]).filter((r) => isPublicReview(r.metadata)), blocked).map(relative);
  } catch {
    return [];
  }
}
