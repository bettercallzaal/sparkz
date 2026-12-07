import { loadDirectory, type DirectoryItem } from "@/lib/directory";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import ExploreClient from "./ExploreClient";

// Explore reads the Hearth list on the server so the first HTML already holds the links
// (agents and crawlers that do not run scripts see them). Filters and sort stay in
// ExploreClient. Same visibility as /api/directory: public Hearths only, and owners
// blocked in either direction are left out (a failed read throws, so it fails closed).
export const dynamic = "force-dynamic";

export default async function ExplorePage() {
  const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
  let items: DirectoryItem[] = [];
  try {
    items = await loadDirectory(unionSets(blockedByMe, blockedBy));
  } catch (err) {
    console.error("[sparkz:explore]", err);
  }
  return <ExploreClient items={items} />;
}
