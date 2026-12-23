// The media embed allowlist (research doc 2491, PR 1). A link only becomes a player when its
// exact hostname is listed here; the embed URL is always one Sparkz builds, never markup
// from the provider. Anything else becomes an Open Graph card.
//
// Portions derived from Add Play Button (https://github.com/bluedrums/AddPlayButton),
// Copyright (c) 2025-2026 Rain On Me Productions, MIT License: the URL-to-embed patterns,
// the iframe allow string and the per-host referrer policy. Rewritten as a hostname table.

export type ProviderId = "youtube" | "spotify" | "soundcloud" | "audius" | "vimeo" | "mixcloud" | "apple-music" | "tiktok" | "djzao" | "songchainn";

export interface Provider {
  id: ProviderId;
  name: string;
  /** Exact hostnames, lowercase. Never a substring match. */
  hosts: string[];
  /** The player URL for a page URL, or null when the URL is not a playable item. */
  embed: (u: URL) => string | null;
  /** oEmbed endpoint for title and art (fixed provider host), or null to use Open Graph. */
  oembed: ((pageUrl: string) => string) | null;
  /** When the player URL can only come from oEmbed (Audius), the iframe src must start with this. */
  embedFromOembed?: string;
  height: number;
  allow: string;
  referrerPolicy: "strict-origin-when-cross-origin" | "no-referrer";
}

const MEDIA_ALLOW = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
const enc = encodeURIComponent;

function youtubeId(u: URL): string | null {
  if (u.hostname === "youtu.be") return u.pathname.slice(1).split("/")[0] || null;
  if (u.pathname === "/watch") return u.searchParams.get("v");
  const m = u.pathname.match(/^\/(shorts|embed|live)\/([A-Za-z0-9_-]{6,20})/);
  return m ? m[2] : null;
}

export const PROVIDERS: Provider[] = [
  {
    id: "youtube",
    name: "YouTube",
    hosts: ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"],
    embed: (u) => {
      const id = youtubeId(u);
      return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    },
    oembed: (p) => `https://www.youtube.com/oembed?format=json&url=${enc(p)}`,
    height: 315,
    allow: MEDIA_ALLOW,
    referrerPolicy: "strict-origin-when-cross-origin",
  },
  {
    id: "spotify",
    name: "Spotify",
    hosts: ["open.spotify.com"],
    embed: (u) => {
      const m = u.pathname.match(/^(?:\/intl-[a-z-]+)?\/(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,40})/);
      return m ? `https://open.spotify.com/embed/${m[1]}/${m[2]}` : null;
    },
    oembed: (p) => `https://open.spotify.com/oembed?url=${enc(p)}`,
    height: 152,
    allow: MEDIA_ALLOW,
    referrerPolicy: "strict-origin-when-cross-origin",
  },
  {
    id: "soundcloud",
    name: "SoundCloud",
    hosts: ["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"],
    embed: (u) => {
      const path = u.pathname.replace(/\/+$/, "");
      if (path.split("/").filter(Boolean).length < 2) return null; // an artist and a track or set
      return `https://w.soundcloud.com/player/?url=${enc(`https://soundcloud.com${path}`)}&visual=true`;
    },
    oembed: (p) => `https://soundcloud.com/oembed?format=json&url=${enc(p)}`,
    height: 166,
    allow: MEDIA_ALLOW,
    referrerPolicy: "strict-origin-when-cross-origin",
  },
  {
    id: "audius",
    name: "Audius",
    hosts: ["audius.co", "www.audius.co"],
    embed: () => null, // the player needs Audius's own track id, which only its oEmbed gives
    oembed: (p) => `https://audius.co/oembed?format=json&url=${enc(p)}`,
    embedFromOembed: "https://audius.co/embed/",
    height: 480,
    allow: "encrypted-media",
    referrerPolicy: "strict-origin-when-cross-origin",
  },
  {
    id: "vimeo",
    name: "Vimeo",
    hosts: ["vimeo.com", "www.vimeo.com", "player.vimeo.com"],
    embed: (u) => {
      const m = u.pathname.match(/^\/(?:video\/)?(\d{5,12})/);
      return m ? `https://player.vimeo.com/video/${m[1]}` : null;
    },
    oembed: (p) => `https://vimeo.com/api/oembed.json?url=${enc(p)}`,
    height: 315,
    allow: MEDIA_ALLOW,
    referrerPolicy: "strict-origin-when-cross-origin",
  },
  {
    id: "mixcloud",
    name: "Mixcloud",
    hosts: ["mixcloud.com", "www.mixcloud.com", "m.mixcloud.com"],
    embed: (u) => {
      const parts = u.pathname.split("/").filter(Boolean);
      return parts.length >= 2 ? `https://www.mixcloud.com/widget/iframe/?feed=${enc(`/${parts[0]}/${parts[1]}/`)}` : null;
    },
    oembed: (p) => `https://www.mixcloud.com/oembed/?format=json&url=${enc(p)}`,
    height: 120,
    allow: MEDIA_ALLOW,
    referrerPolicy: "strict-origin-when-cross-origin",
  },
  {
    id: "apple-music",
    name: "Apple Music",
    hosts: ["music.apple.com"],
    embed: (u) => (/^\/[a-z]{2}\/(album|playlist|song|music-video)\//.test(u.pathname) ? `https://embed.music.apple.com${u.pathname}${u.search}` : null),
    oembed: null, // no oEmbed; title and art come from the page's Open Graph tags
    height: 175,
    allow: MEDIA_ALLOW,
    referrerPolicy: "strict-origin-when-cross-origin",
  },
  {
    id: "tiktok",
    name: "TikTok",
    hosts: ["tiktok.com", "www.tiktok.com", "m.tiktok.com"],
    embed: (u) => {
      const m = u.pathname.match(/\/video\/(\d{8,25})/);
      return m ? `https://www.tiktok.com/player/v1/${m[1]}` : null;
    },
    oembed: (p) => `https://www.tiktok.com/oembed?url=${enc(p)}`,
    height: 575,
    allow: MEDIA_ALLOW,
    referrerPolicy: "strict-origin-when-cross-origin",
  },
  {
    // DJ ZAO, The ZAO's own live mixer (bettercallzaal/DJ-ZAO). Only a listener lobby plays in a
    // Hearth (dj.thezao.com/lobby/<name>); the mixer itself never does. DJ ZAO lets trysparkz.com
    // frame that page (CSP frame-ancestors, DJ-ZAO #108). Zaal, 5 Dec: music on Sparkz (desk #245).
    id: "djzao",
    name: "DJ ZAO",
    hosts: ["dj.thezao.com"],
    embed: (u) => {
      const m = u.pathname.match(/^\/lobby\/([A-Za-z0-9_-]{1,40})\/?$/);
      return m ? `https://dj.thezao.com/lobby/${m[1]}` : null;
    },
    oembed: null, // title and art from the page's Open Graph tags
    height: 420,
    allow: "autoplay; encrypted-media; fullscreen",
    referrerPolicy: "strict-origin-when-cross-origin",
  },
  {
    // SONGCHAINN (songchainn.com, songchainn.xyz before 23 Dec 2026), the ZAO artists' music home. A song's player page
    // (/embed/<artist>/<song>) and its song page (/<artist>/<song>) both play here; SONGCHAINN
    // lets any site frame the player (frame-ancestors *). Licence (IMan, 10 Dec 2026): IMan and
    // Zaal play free as marketing; anyone else streaming must hold 10,000 of that song's coin,
    // stated in songchainn.com/feed.json. No coin is live yet, so nothing is checked here.
    id: "songchainn",
    name: "SONGCHAINN",
    hosts: ["songchainn.com", "www.songchainn.com", "songchainn.xyz", "www.songchainn.xyz"],
    embed: (u) => {
      const m = u.pathname.match(/^\/(?:embed\/)?([a-z0-9-]{1,60})\/([a-z0-9-]{1,80})\/?$/);
      if (!m || ["feed", "embed", "api", "admin"].includes(m[1])) return null;
      return `https://www.songchainn.com/embed/${m[1]}/${m[2]}`;
    },
    oembed: null, // title and art from the page's Open Graph tags
    height: 200,
    allow: "autoplay; encrypted-media",
    referrerPolicy: "strict-origin-when-cross-origin",
  },
];

/** The provider for this URL by exact hostname, or null. https only. */
export function providerFor(raw: string): { provider: Provider; url: URL } | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
  const host = u.hostname.toLowerCase();
  const provider = PROVIDERS.find((p) => p.hosts.includes(host));
  return provider ? { provider, url: u } : null;
}

/** Every host a player iframe may load from, for a future CSP frame-src. */
export const PLAYER_HOSTS = [
  "https://www.youtube-nocookie.com",
  "https://open.spotify.com",
  "https://w.soundcloud.com",
  "https://audius.co",
  "https://player.vimeo.com",
  "https://www.mixcloud.com",
  "https://embed.music.apple.com",
  "https://www.tiktok.com",
  "https://dj.thezao.com",
  "https://www.songchainn.com",
];
