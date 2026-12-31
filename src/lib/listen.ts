import { SONGCHAINN_PARTNER } from "@/lib/partner-songchainn";
import { formatCount, loadListenArtists, loadScArtist, loadScSignal, pulsesText, songEmbedUrl, type ScSong } from "@/lib/songchainn-feed";
import { loadLitHearths } from "@/lib/torches";
import { songPath, type SongRef } from "@/lib/playlists";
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

/** A song with its own address on Sparkz (/listen/<artist>/<song>). */
export type LinkedSong = SongRow & { path: string };

/**
 * These songs, in this order, for a playlist or one song's page. Same rule as the rest of
 * Listen: only artists with an open Hearth, and only songs Sparkz can play itself. Null:
 * nothing could be read; an empty list: read, but none of them is there.
 */
export async function loadSongs(refs: readonly SongRef[], hidden: ReadonlySet<string>): Promise<LinkedSong[] | null> {
  const slugs = [...new Set(refs.map((r) => r.artist))];
  const [lit, feeds] = await Promise.all([
    loadLitHearths(SONGCHAINN_PARTNER, hidden),
    Promise.all(slugs.map((slug) => loadScArtist(slug))),
  ]);
  // loadLitHearths gives an empty list when its read fails; there is always at least one.
  if (lit.length === 0 || feeds.every((f) => f === null)) return null;
  const open = new Set(lit.map((h) => h.slug));
  const artists = new Map(slugs.map((slug, i) => [slug, feeds[i]]));
  return refs.flatMap((r) => {
    const feed = artists.get(r.artist);
    const hearth = feed?.artist.hearth_slug;
    const s = feed?.songs.find((x) => x.song_slug === r.song);
    return s?.audio_url && hearth && open.has(hearth) ? [{ ...toRow(s, hearth), path: songPath(r) }] : [];
  });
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
