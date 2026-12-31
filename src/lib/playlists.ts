// Playlists on Sparkz: one address, one Play button, only the songs on the list (IMan,
// 31 Dec 2026: "he needs a playlist ... he just plays"). A list holds song addresses only;
// the names, covers and files are read live from the SONGCHAINN feeds (lib/listen.ts), so a
// song that is taken down, or whose artist's Hearth is closed, simply drops out.

export interface SongRef {
  artist: string;
  song: string;
}

export interface Playlist {
  slug: string;
  title: string;
  note: string;
  songs: readonly SongRef[];
}

export const PLAYLISTS: readonly Playlist[] = [
  {
    slug: "hype",
    title: "Hype",
    note: "Picked by IMan Afrikah. Press play and let it run.",
    songs: [
      { artist: "iman-afrikah", song: "big-moves" },
      { artist: "iman-afrikah", song: "spark" },
      { artist: "7roo7h", song: "super-based" },
      { artist: "iman-afrikah", song: "built-for-it" },
      { artist: "n6a", song: "back-on-my-shit" },
      { artist: "iman-afrikah", song: "reactive" },
      { artist: "7roo7h", song: "onchain" },
      { artist: "iman-afrikah", song: "speed" },
      { artist: "iman-afrikah", song: "kept-it-pushing" },
      { artist: "7roo7h", song: "the-diamond-path" },
      { artist: "iman-afrikah", song: "bra-bra" },
      { artist: "n6a", song: "i-m-him" },
      { artist: "7roo7h", song: "ahead-of-time" },
      { artist: "iman-afrikah", song: "made" },
      { artist: "iman-afrikah", song: "end-game" },
      { artist: "7roo7h", song: "7" },
      { artist: "iman-afrikah", song: "wge" },
      { artist: "7roo7h", song: "tweaking" },
      { artist: "iman-afrikah", song: "sweet" },
      { artist: "7roo7h", song: "discord" },
      { artist: "iman-afrikah", song: "ohnahji" },
      { artist: "t-raw", song: "badness-unleashed" },
      { artist: "7roo7h", song: "self-advice" },
      { artist: "iman-afrikah", song: "turn-it-up-again" },
      { artist: "7roo7h", song: "the-sumo-wresler" },
      { artist: "iman-afrikah", song: "style-up" },
      { artist: "n6a", song: "flood" },
      { artist: "7roo7h", song: "eve-s-daughter" },
      { artist: "7roo7h", song: "the-flower" },
      { artist: "iman-afrikah", song: "last-night-freestyle" },
    ],
  },
];

export function findPlaylist(slug: string): Playlist | null {
  return PLAYLISTS.find((p) => p.slug === slug) ?? null;
}

/** A song's own address on Sparkz. */
export const songPath = (r: SongRef) => `/listen/${r.artist}/${r.song}`;

/**
 * The same address, read back from the song's player address (songEmbedUrl), which every song
 * row carries. Null for a song Sparkz cannot play itself, or whose artist has no open Hearth.
 */
export function songPageOf(s: { embedUrl: string; audioUrl?: string | null; hearthHref?: string | null }): string | null {
  if (!s.audioUrl || s.hearthHref === null) return null;
  const m = /\/embed\/([a-z0-9][a-z0-9-]*)\/([a-z0-9][a-z0-9-]*)$/.exec(s.embedUrl);
  return m ? songPath({ artist: m[1], song: m[2] }) : null;
}
