import { loadPublicHearthsResult } from "@/lib/public-hearths";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import type { SceneSpark } from "./HearthScene";

// Real data only: the public Hearth names the app already loads for the home page.
// When the list is unavailable, the scene shows the Hearth alone and the page says the
// list could not be loaded.
export async function loadScene(): Promise<{ sparks: SceneSpark[]; total: number; unavailable: boolean }> {
  // Left out: owners the viewer blocked and owners who blocked the viewer (the latter fails
  // closed: a failed read throws rather than listing a Hearth the viewer must not see).
  const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
  const list = await loadPublicHearthsResult(undefined, unionSets(blockedByMe, blockedBy));
  return {
    sparks: list.hearths.map((h) => ({ slug: h.slug, name: h.name })),
    total: list.hearths.length,
    unavailable: list.status === "unavailable",
  };
}
