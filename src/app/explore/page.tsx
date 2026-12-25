import { loadDirectory, type DirectoryItem } from "@/lib/directory";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import { loadListenOrWhy } from "@/lib/listen";
import ListenClient from "./ListenClient";
import ExploreClient from "./ExploreClient";

// Explore reads the Hearth list on the server so the first HTML already holds the links
// (agents and crawlers that do not run scripts see them). Filters and sort stay in
// ExploreClient. Same visibility as /api/directory: public Hearths only, and owners
// blocked in either direction are left out (a failed read throws, so it fails closed).
export const dynamic = "force-dynamic";

export default async function ExplorePage({ searchParams }: { searchParams: Promise<{ music?: string | string[] }> }) {
  const listen = (await searchParams).music === "1";
  const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
  const hidden = unionSets(blockedByMe, blockedBy);
  const music = listen ? loadListenOrWhy(hidden) : Promise.resolve(null);
  let items: DirectoryItem[] = [];
  let listFailed = false;
  try {
    items = await loadDirectory(hidden);
  } catch (err) {
    console.error("[sparkz:explore]", err);
    listFailed = true;
  }
  const data = await music;
  if (data && typeof data !== "string") {
    return <ListenClient {...data} hearths={items.filter((h) => h.music && h.status !== "dormant")} />;
  }
  // Listen with no songs (data says why) shows the music Hearths under a line that says so.
  // The key resets the filters when somebody already on Explore taps Listen, or the other way.
  return <ExploreClient key={listen ? "listen" : "explore"} items={items} noSongs={data} listFailed={listFailed} />;
}
