import { loadPublicHearths } from "@/lib/public-hearths";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import type { SceneSpark } from "./HearthScene";

// Real data only: the public Hearth names the app already loads for the home page.
// Empty when the database is unreachable, and the scene then shows the Hearth alone.
export async function loadScene(): Promise<{ sparks: SceneSpark[]; total: number }> {
  // Left out: owners the viewer blocked and owners who blocked the viewer (the latter fails
  // closed: a failed read throws rather than listing a Hearth the viewer must not see).
  const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
  const hearths = await loadPublicHearths(unionSets(blockedByMe, blockedBy));
  return {
    sparks: hearths.map((h) => ({ slug: h.slug, name: h.name })),
    total: hearths.length,
  };
}
