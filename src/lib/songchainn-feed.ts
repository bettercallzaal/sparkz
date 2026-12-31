import { z } from "zod";
import { safeAudioUrl } from "@/lib/song-audio";
import { SONGCHAINN_SITE } from "@/lib/songchainn-site";

// SONGCHAINN's live feeds, read on the server for the Hearths it lit (Zaal: "Songchain torch.
// Is its own sparkz app"; IMan, 13 Dec 2026: the Hearths must match the artists' SONGCHAINN
// profiles, play their songs, and show the signal of what is going on).
//
//   <SONGCHAINN_SITE>/feed/artists.json   every artist's profile
//   <SONGCHAINN_SITE>/feed/<slug>.json    one artist: profile and songs
//   <SONGCHAINN_SITE>/feed/signal.json    today's top 10 and the latest moments
//
// Everything in them is outside data, so it is parsed with Zod, pictures must be https, and
// every player address is rebuilt here from checked slugs on SONGCHAINN's own site, never
// taken as sent. A failed read gives null and the page leaves the section out: nothing is
// ever shown as zero or empty because a read failed. No key, no env var, no database.

const REVALIDATE_SECONDS = 120;
const TIMEOUT_MS = 4000;

const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const count = z.number().int().nonnegative().catch(0);
// A picture that is not https (or not a string at all) is dropped, never shown. An apostrophe
// is legal in a web address and some covers have one ("don't.jpg"), so it is written as %27:
// the picture shows, and it still cannot end a quoted url('...') early.
const picture = z
  .string()
  .max(1000)
  .nullish()
  .transform((u) => (typeof u === "string" && /^https:\/\/[^\s"<>]+$/.test(u) ? u.replaceAll("'", "%27") : null))
  .catch(null);
const text = (max: number) => z.string().trim().max(max);

const artistSchema = z.object({
  id: text(64),
  name: text(80).min(1),
  slug,
  image: picture,
  cover: picture,
  bio: text(2000).nullish().catch(null),
  verified: z.boolean().catch(false),
  songs: count,
  plays: count,
  supporters: count,
  hearth_slug: slug.nullish().catch(null),
});

const songSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  title: text(200).min(1),
  artist: text(80).min(1),
  artist_slug: slug,
  song_slug: slug,
  artwork: picture,
  /** The song file, when it is on SONGCHAINN's R2 storage; null plays in SONGCHAINN's player. */
  audio_url: z.unknown().transform(safeAudioUrl),
  plays: count,
  supporters: count,
  /** Pulses: a listener on SONGCHAINN marking the moment the song hit them. */
  pulses: count,
});

const topSchema = songSchema.extend({
  rank: z.number().int().min(1).max(50),
  plays_week: count,
  hearth_slug: slug.nullish().catch(null),
});

// A song's page, /<artist>/<song> on SONGCHAINN and nothing else, rebuilt on its own site.
const SONG_PAGE = /^https:\/\/(?:www\.)?songchainn\.com\/([a-z0-9][a-z0-9-]{0,79})\/([a-z0-9][a-z0-9-]{0,79})$/;
const songPage = z
  .string()
  .nullish()
  .transform((u) => {
    const m = SONG_PAGE.exec(u ?? "");
    return m ? `${SONGCHAINN_SITE}/${m[1]}/${m[2]}` : null;
  })
  .catch(null);

const momentSchema = z.object({
  kind: z.enum(["release", "song_support", "artist_support", "battle", "pulse"]),
  at: z.string().datetime({ offset: true }),
  text: text(200).min(1),
  /** The song it is about, on SONGCHAINN. Null: it is about an artist or a battle. */
  url: songPage,
  artist_slug: slug.nullish().catch(null),
  hearth_slug: slug.nullish().catch(null),
});

// Lists drop a bad row rather than failing the whole read.
const listOf = <T extends z.ZodTypeAny>(item: T) =>
  z.array(z.unknown()).transform((rows) =>
    rows.flatMap((r) => {
      const p = item.safeParse(r);
      return p.success ? [p.data as z.infer<T>] : [];
    }),
  );

export const artistsFeedSchema = z.object({ artists: listOf(artistSchema) });
export const artistFeedSchema = z.object({ artist: artistSchema.nullable(), songs: listOf(songSchema) });
export const signalFeedSchema = z.object({
  updated_at: z.string().datetime({ offset: true }),
  top10: listOf(topSchema),
  moments: listOf(momentSchema),
  plays_week: count,
  plays_total: count,
  pulses_week: count,
  live_battle: z.object({ a: text(80), b: text(80) }).nullish().catch(null),
});

export type ScArtist = z.infer<typeof artistSchema>;
export type ScSong = z.infer<typeof songSchema>;
export type ScTopSong = z.infer<typeof topSchema>;
export type ScMoment = z.infer<typeof momentSchema>;
export type ScSignal = z.infer<typeof signalFeedSchema>;

/** SONGCHAINN's player for one song, the same address lib/embeds/providers.ts allows. */
export function songEmbedUrl(s: { artist_slug: string; song_slug: string }): string {
  return `${SONGCHAINN_SITE}/embed/${s.artist_slug}/${s.song_slug}`;
}

/** 1234 -> "1.2K", the way streams are shown on SONGCHAINN. */
export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, "")}K`;
  return String(n);
}

/** "1 pulse", "48 pulses". */
export const pulsesText = (n: number) => `${formatCount(n)} ${n === 1 ? "pulse" : "pulses"}`;

/** The Hearths whose artists have a song in today's top 10: they glow for the day. */
export function glowingHearths(signal: ScSignal | null): Set<string> {
  return new Set((signal?.top10 ?? []).flatMap((s) => (s.hearth_slug ? [s.hearth_slug] : [])));
}

/** The artist behind a Hearth, matched by the Hearth slug SONGCHAINN recorded when it lit it. */
export function artistForHearth(hearthSlug: string, artists: readonly ScArtist[] | null): ScArtist | null {
  return artists?.find((a) => a.hearth_slug === hearthSlug) ?? null;
}

type Fetcher = (url: string, init: RequestInit & { next?: { revalidate: number } }) => Promise<Response>;

async function readFeed<T>(path: string, schema: z.ZodType<T>, fetcher: Fetcher): Promise<T | null> {
  try {
    const res = await fetcher(`${SONGCHAINN_SITE}${path}`, {
      next: { revalidate: REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    const parsed = schema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function loadScArtists(fetcher: Fetcher = fetch): Promise<ScArtist[] | null> {
  return (await readFeed("/feed/artists.json", artistsFeedSchema, fetcher))?.artists ?? null;
}

export async function loadScArtist(artistSlug: string, fetcher: Fetcher = fetch): Promise<{ artist: ScArtist; songs: ScSong[] } | null> {
  if (!slug.safeParse(artistSlug).success) return null;
  const feed = await readFeed(`/feed/${artistSlug}.json`, artistFeedSchema, fetcher);
  return feed?.artist ? { artist: feed.artist, songs: feed.songs } : null;
}

/** How many of one artist's songs a Listen row shows; the rest are on their Hearth. */
export const LISTEN_PER_ARTIST = 12;

export interface ListenArtist {
  name: string;
  hearth_slug: string;
  image: string | null;
  plays: number;
  songs: ScSong[];
}

/**
 * The music for Listen (/explore?music=1), grouped by artist: every SONGCHAINN artist whose
 * Hearth is in `openHearths`, most streamed artist first, each with their most streamed
 * songs. A song two artists share shows once, under the first. The artists' Hearths sit under
 * SONGCHAINN's, so Explore's own list never showed them (Zaal, 13 Dec 2026: "where are the
 * songs"), and one flat list of songs had no order to it (IMan, 14 Dec 2026). An artist whose
 * feed fails is left out; null means nothing could be read at all. `perArtist` is raised only
 * for search, which has to find every song and not just the ones the rows show.
 */
export async function loadListenArtists(
  openHearths: ReadonlySet<string>,
  fetcher: Fetcher = fetch,
  perArtist: number = LISTEN_PER_ARTIST,
): Promise<ListenArtist[] | null> {
  const artists = await loadScArtists(fetcher);
  if (!artists) return null;
  const open = artists
    .flatMap((a) => (a.hearth_slug && openHearths.has(a.hearth_slug) ? [{ ...a, hearth_slug: a.hearth_slug }] : []))
    .sort((a, b) => b.plays - a.plays);
  const feeds = await Promise.all(open.map((a) => loadScArtist(a.slug, fetcher)));
  if (open.length > 0 && feeds.every((f) => f === null)) return null;
  // A song shared by two artists shows once, on the first row it makes. It is marked seen
  // only once it is in a row, so one that missed an earlier artist's top LISTEN_PER_ARTIST
  // still shows on the next artist's row.
  const seen = new Set<string>();
  return open.flatMap((a, i) => {
    const songs: ScSong[] = [];
    for (const s of [...(feeds[i]?.songs ?? [])].sort((x, y) => y.plays - x.plays)) {
      if (songs.length >= perArtist) break;
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      songs.push(s);
    }
    return songs.length > 0 ? [{ name: a.name, hearth_slug: a.hearth_slug, image: a.image, plays: a.plays, songs }] : [];
  });
}

export async function loadScSignal(fetcher: Fetcher = fetch): Promise<ScSignal | null> {
  return readFeed("/feed/signal.json", signalFeedSchema, fetcher);
}
