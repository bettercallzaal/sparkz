import type { Metadata } from "next";
import { getServiceClient } from "@/lib/supabase/server";
import { PUBLIC_REVIEW_FILTER } from "@/lib/sanitize";
import { isBlockedHearth } from "@/lib/moderation";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import { buildChecklist, type ChecklistRow } from "@/lib/hearth-checklist";
import type { Hearth } from "@/lib/supabase/types";
import ChecklistClient from "./ChecklistClient";

// The Hearth checklist (ORD-2493): every public Hearth with a check per item, from each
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
  let failed = false;
  try {
    const { data, error } = await getServiceClient()
      .from("hearths")
      .select("slug, name, owner_fid, owner_wallet, economic_config, metadata")
      .or(PUBLIC_REVIEW_FILTER);
    if (error) throw error;
    rows = buildChecklist(((data as Hearth[]) ?? []).filter((h) => !isBlockedHearth(h, hidden)));
  } catch (err) {
    console.error("[sparkz:hearths]", err);
    failed = true;
  }
  return <ChecklistClient rows={rows} failed={failed} />;
}
