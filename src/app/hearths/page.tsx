import type { Metadata } from "next";
import { getServiceClient } from "@/lib/supabase/server";
import { PUBLIC_REVIEW_FILTER } from "@/lib/sanitize";
import { isBlockedHearth } from "@/lib/moderation";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import { buildChecklist, readAllPages, type ChecklistRow } from "@/lib/hearth-checklist";
import { hearthLogo } from "@/lib/hearth-logo";
import { isProjectHearth } from "@/lib/partner-songchainn";
import type { Hearth } from "@/lib/supabase/types";
import { currentHearth } from "@/lib/zao-seed";
import ChecklistClient from "./ChecklistClient";

// The Hearth checklist (ORD-2493): every public project Hearth with a check per item, from each
// Hearth's own record. Same visibility as Explore: public Hearths only, owners blocked in
// either direction left out. A failed read shows an empty list with a note, never a guess.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hearth checklist",
  description: "Every Hearth and what it has: website, GitHub, Empire, token, treasury, leaderboard, hat.",
};

export default async function HearthChecklistPage() {
  const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
  const hidden = unionSets(blockedByMe, blockedBy);
  let rows: ChecklistRow[] = [];
  const pictures: Record<string, string | null> = {};
  let failed = false;
  let partial = false;
  try {
    const db = getServiceClient();
    // Paged with a total, so a large directory is never cut silently.
    const read = await readAllPages<Hearth>(async (from, to) => {
      const { data, error, count } = await db
        .from("hearths")
        .select("slug, name, owner_fid, owner_wallet, economic_config, metadata", { count: "exact" })
        .or(PUBLIC_REVIEW_FILTER)
        .order("slug")
        .range(from, to);
      if (error) throw error;
      return { rows: (data as Hearth[]) ?? [], total: count };
    });
    partial = !read.complete;
    const open = read.rows.filter((h) => !isBlockedHearth(h, hidden) && isProjectHearth(h)).map(currentHearth);
    rows = buildChecklist(open);
    for (const h of open) pictures[h.slug] = hearthLogo(h);
  } catch (err) {
    console.error("[sparkz:hearths]", err);
    failed = true;
  }
  return <ChecklistClient rows={rows} pictures={pictures} failed={failed} partial={partial} />;
}
