import { SONGCHAINN_PARTNER } from "@/lib/partner-songchainn";
import { formatCount, loadListenArtists, loadScSignal, pulsesText, songEmbedUrl, type ScSong } from "@/lib/songchainn-feed";
import { loadLitHearths } from "@/lib/torches";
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
    pulsesLabel: s.pulses > 0 ? pulsesText(s.pulses) : null,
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
// Null (the feed is down, or no artist's Hearth is open) leaves the plain Hearth list.
export async function loadListen(hidden: ReadonlySet<string>): Promise<ListenData | null> {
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
