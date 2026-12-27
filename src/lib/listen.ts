import { SONGCHAINN_PARTNER } from "@/lib/partner-songchainn";
import { formatCount, loadListenArtists, loadScSignal, songEmbedUrl, type ScSong } from "@/lib/songchainn-feed";
import { loadLitHearths, loadLitHearthsOrNull } from "@/lib/torches";
import { whyNoSongs, type NoSongs } from "@/lib/listen-state";
import type { SongRow } from "@/app/_components/SongchainnSongs";
import type { ListenArtistRow, ListenData } from "@/app/explore/ListenClient";

function toRow(s: ScSong, hearth: string): SongRow {
  return {
    id: s.id,
    title: s.title,
    artist: s.artist,
    artwork: s.artwork,
    embedUrl: songEmbedUrl(s),
    audioUrl: s.audio_url,
    plays: s.plays,
    playsLabel: formatCount(s.plays),
    hearthHref: `/c/${hearth}`,
  };
}

/** Every song of every artist with an open Hearth, for the search on Listen. Null: not readable. */
export async function loadEverySong(hidden: ReadonlySet<string>): Promise<Pick<ListenArtistRow, "name" | "songs">[] | null> {
  const open = new Set((await loadLitHearths(SONGCHAINN_PARTNER, hidden)).map((h) => h.slug));
  const artists = await loadListenArtists(open, fetch, Infinity);
  return artists && artists.map((a) => ({ name: a.name, songs: a.songs.map((s) => toRow(s, a.hearth_slug)) }));
}

// The music on Sparkz: only songs whose artist has an open Hearth. Listen (/explore?music=1)
// shows it, and /api/listen hands it to the player to keep going. For Listen: today's top 10, the artists, then a row of songs per artist.
// With no songs it says why (the open Hearths or the feed could not be read, or no artist's
// Hearth is open), and the page shows the plain Hearth list under a line that says so.
// fetcher is for tests.
export async function loadListenOrWhy(
  hidden: ReadonlySet<string>,
  fetcher?: Parameters<typeof loadScSignal>[0],
): Promise<ListenData | NoSongs> {
  // A failed database read is "failed", never "empty": the page must not say there are no songs.
  const lit = await loadLitHearthsOrNull(SONGCHAINN_PARTNER, hidden);
  if (!lit) return "failed";
  const open = new Set(lit.map((h) => h.slug));
  const [artists, signal] = await Promise.all([loadListenArtists(open, fetcher), loadScSignal(fetcher)]);
  const why = whyNoSongs(artists);
  if (why || !artists) return why ?? "failed";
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

/** The songs, or null when there are none to show. /api/listen hands this to the player. */
export async function loadListen(hidden: ReadonlySet<string>): Promise<ListenData | null> {
  const listen = await loadListenOrWhy(hidden);
  return typeof listen === "string" ? null : listen;
}
