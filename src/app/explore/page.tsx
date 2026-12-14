import { loadDirectory, type DirectoryItem } from "@/lib/directory";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import { SONGCHAINN_PARTNER } from "@/lib/partner-songchainn";
import { formatCount, loadListenArtists, loadScSignal, songEmbedUrl, songPageUrl, type ScSong } from "@/lib/songchainn-feed";
import { loadLitHearths } from "@/lib/torches";
import type { SongRow } from "@/app/_components/SongchainnSongs";
import ListenClient, { type ListenData } from "./ListenClient";
import ExploreClient from "./ExploreClient";

// Explore reads the Hearth list on the server so the first HTML already holds the links
// (agents and crawlers that do not run scripts see them). Filters and sort stay in
// ExploreClient. Same visibility as /api/directory: public Hearths only, and owners
// blocked in either direction are left out (a failed read throws, so it fails closed).
export const dynamic = "force-dynamic";

function toRow(s: ScSong, hearth: string): SongRow {
  return {
    id: s.id,
    title: s.title,
    artist: s.artist,
    artwork: s.artwork,
    embedUrl: songEmbedUrl(s),
    audioUrl: s.audio_url,
    pageUrl: songPageUrl(s),
    plays: s.plays,
    playsLabel: formatCount(s.plays),
    hearthHref: `/c/${hearth}`,
  };
}

// Listen (/explore?music=1): today's top 10, the artists, then a row of songs per artist.
// Null (the feed is down, or no artist's Hearth is open) leaves the plain Hearth list.
async function loadListen(hidden: ReadonlySet<string>): Promise<ListenData | null> {
  const open = new Set((await loadLitHearths(SONGCHAINN_PARTNER, hidden)).map((h) => h.slug));
  const [artists, signal] = await Promise.all([loadListenArtists(open), loadScSignal()]);
  if (!artists || artists.length === 0) return null;
  return {
    top: (signal?.top10 ?? []).flatMap((s) =>
      s.hearth_slug && open.has(s.hearth_slug) ? [{ ...toRow(s, s.hearth_slug), rank: s.rank }] : [],
    ),
    artists: artists.map((a) => ({
      name: a.name,
      href: `/c/${a.hearth_slug}`,
      image: a.image,
      plays: a.plays,
      songs: a.songs.map((s) => toRow(s, a.hearth_slug)),
    })),
  };
}

export default async function ExplorePage({ searchParams }: { searchParams: Promise<{ music?: string | string[] }> }) {
  const listen = (await searchParams).music === "1";
  const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
  const hidden = unionSets(blockedByMe, blockedBy);
  const music = listen ? loadListen(hidden) : Promise.resolve(null);
  let items: DirectoryItem[] = [];
  try {
    items = await loadDirectory(hidden);
  } catch (err) {
    console.error("[sparkz:explore]", err);
  }
  const data = await music;
  if (data) return <ListenClient {...data} hearths={items.filter((h) => h.music && h.status !== "dormant")} />;
  // The key resets the filters when somebody already on Explore taps Listen, or the other way.
  return <ExploreClient key={listen ? "listen" : "explore"} items={items} />;
}
