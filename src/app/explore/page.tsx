import { loadDirectory, type DirectoryItem } from "@/lib/directory";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import { SONGCHAINN_PARTNER } from "@/lib/partner-songchainn";
import { formatCount, loadListenSongs, songEmbedUrl, songPageUrl } from "@/lib/songchainn-feed";
import { loadLitHearths } from "@/lib/torches";
import type { SongRow } from "@/app/_components/SongchainnSongs";
import ExploreClient from "./ExploreClient";

// Explore reads the Hearth list on the server so the first HTML already holds the links
// (agents and crawlers that do not run scripts see them). Filters and sort stay in
// ExploreClient. Same visibility as /api/directory: public Hearths only, and owners
// blocked in either direction are left out (a failed read throws, so it fails closed).
export const dynamic = "force-dynamic";

// Listen (/explore?music=1) opens on songs: every open SONGCHAINN artist's most streamed.
async function listenRows(hidden: ReadonlySet<string>): Promise<SongRow[]> {
  const open = new Set((await loadLitHearths(SONGCHAINN_PARTNER, hidden)).map((h) => h.slug));
  return ((await loadListenSongs(open)) ?? []).map((s) => ({
    id: s.id,
    title: s.title,
    artist: s.artist,
    artwork: s.artwork,
    embedUrl: songEmbedUrl(s),
    pageUrl: songPageUrl(s),
    plays: s.plays,
    playsLabel: formatCount(s.plays),
    hearthHref: `/c/${s.hearth_slug}`,
  }));
}

export default async function ExplorePage({ searchParams }: { searchParams: Promise<{ music?: string | string[] }> }) {
  const listen = (await searchParams).music === "1";
  const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
  const hidden = unionSets(blockedByMe, blockedBy);
  const songsRead = listen ? listenRows(hidden) : Promise.resolve([]);
  let items: DirectoryItem[] = [];
  try {
    items = await loadDirectory(hidden);
  } catch (err) {
    console.error("[sparkz:explore]", err);
  }
  // The key resets the filters when somebody already on Explore taps Listen, or the other way.
  return <ExploreClient key={listen ? "listen" : "explore"} items={items} songs={await songsRead} />;
}
