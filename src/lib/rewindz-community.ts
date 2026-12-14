import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isPublicReview } from "@/lib/sanitize";

// Community-level Rewindz: one recap per community, driven by a config. Public data only,
// no sign-in, no wallet addresses. Personal Rewindz (PR #494) is a separate, signed-in surface.

export type SourceId = "sparkz" | "wavewarz-info" | "wavezstation";

export interface CommunityConfig {
  slug: string;
  name: string;
  tagline: string;
  /** Hex colour used for the card accent. */
  accent: string;
  /** Public https image, or null to show an initial. */
  logoUrl: string | null;
  /** Half-open range [start, end), ISO dates. */
  period: { start: string; end: string; label: string };
  /** Sources that exist today and are publicly readable. Empty means none exist yet. */
  sources: SourceId[];
  /** Plain-language note shown when there is nothing to show. */
  emptyNote: string;
}

export interface RewindzCard {
  title: string;
  value: string;
  detail: string;
}

export type SectionStatus = "ok" | "error";

export interface RewindzSection {
  source: SourceId;
  heading: string;
  status: SectionStatus;
  cards: RewindzCard[];
  /** Where the numbers come from, shown under the cards. */
  credit: string;
  message?: string;
}

const PERIOD_2026 = { start: "2026-01-01", end: "2027-01-01", label: "2026 so far" };

export const COMMUNITY_CONFIGS: Record<string, CommunityConfig> = {
  zao: {
    slug: "zao",
    name: "The ZAO",
    tagline: "Music first. Community second. Technology third.",
    accent: "#f5a623",
    logoUrl: null,
    period: PERIOD_2026,
    sources: ["sparkz"],
    emptyNote: "No public activity recorded for this period yet.",
  },
  wavewarz: {
    slug: "wavewarz",
    name: "WaveWarZ",
    tagline: "Onchain music battles on Solana.",
    accent: "#7ec1fb",
    logoUrl: "https://wavewarz.info/wavewarz-logo.png",
    period: PERIOD_2026,
    sources: ["wavewarz-info"],
    emptyNote: "No public battle data available for this period yet.",
  },
  wavestation: {
    slug: "wavestation",
    name: "WaveStation",
    tagline: "Song drops backed by supporters.",
    accent: "#4ade80",
    logoUrl: null,
    period: PERIOD_2026,
    sources: ["wavezstation"],
    emptyNote: "No public song data available for this period yet.",
  },
};

export function getCommunityConfig(slug: string): CommunityConfig | null {
  return Object.hasOwn(COMMUNITY_CONFIGS, slug) ? COMMUNITY_CONFIGS[slug] : null;
}

export function inPeriod(iso: string | null | undefined, period: { start: string; end: string }): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  return Number.isFinite(t) && t >= Date.parse(period.start) && t < Date.parse(period.end);
}

const num = (n: number, digits = 0) => n.toLocaleString("en-US", { maximumFractionDigits: digits });

// The database returns at most this many rows per query (Supabase default is 1000). A result
// that reaches it may be truncated, so its count is shown as a lower bound, never as exact.
export const ROW_CAP = 1000;
const LOOKUP_CHUNK = 200;
const countText = (n: number, capped: boolean) => `${capped ? "At least " : ""}${num(n)}`;

export type FetchLike = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

async function getJson<T>(fetchFn: FetchLike, url: string, schema: z.ZodType<T>): Promise<T> {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`source returned an error status`);
  const parsed = schema.safeParse(await res.json());
  if (!parsed.success) throw new Error("source returned an unexpected shape");
  return parsed.data;
}

// ---- Sparkz (The ZAO) -------------------------------------------------------------------

type Row = Record<string, unknown>;

async function sparkzSection(db: SupabaseClient, period: CommunityConfig["period"]): Promise<RewindzSection> {
  // gt on one millisecond before start gives an inclusive start without a gte helper.
  const after = new Date(Date.parse(period.start) - 1).toISOString();
  const before = period.end;
  const [hearths, boosts, prs] = await Promise.all([
    db.from("hearths").select("id, metadata").gt("created_at", after).lt("created_at", before),
    db.from("hearth_backers").select("hearth_id").eq("kind", "boost").gt("created_at", after).lt("created_at", before),
    db.from("contribution_records").select("id").gt("merged_at", after).lt("merged_at", before),
  ]);
  for (const r of [hearths, boosts, prs]) if (r.error) throw new Error(r.error.message);

  const publicHearths = ((hearths.data ?? []) as Row[]).filter((row) => isPublicReview(row.metadata)).length;
  const boostRows = ((boosts.data ?? []) as Row[]).filter((row) => typeof row.hearth_id === "string");
  const ids = [...new Set(boostRows.map((row) => row.hearth_id as string))];
  let publicBoosts = 0;
  let lookupCapped = false;
  if (ids.length) {
    // Look up only the Hearths that were boosted, in chunks well under the row cap, so the
    // lookup cannot truncate. A chunk that still reaches the cap marks the count a lower bound.
    const publicIds = new Set<unknown>();
    for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
      const lookup = await db.from("hearths").select("id, metadata").in("id", ids.slice(i, i + LOOKUP_CHUNK));
      if (lookup.error) throw new Error(lookup.error.message);
      const rows = (lookup.data ?? []) as Row[];
      if (rows.length >= ROW_CAP) lookupCapped = true;
      for (const row of rows) if (isPublicReview(row.metadata)) publicIds.add(row.id);
    }
    publicBoosts = boostRows.filter((row) => publicIds.has(row.hearth_id)).length;
  }
  const merged = (prs.data ?? []).length;
  const hearthsCapped = (hearths.data ?? []).length >= ROW_CAP;
  const boostsCapped = lookupCapped || (boosts.data ?? []).length >= ROW_CAP;
  const prsCapped = merged >= ROW_CAP;
  return {
    source: "sparkz",
    heading: "On Sparkz",
    status: "ok",
    cards: [
      { title: "Public Hearths started", value: countText(publicHearths, hearthsCapped), detail: hearthsCapped ? "Counted from the first 1,000 rows" : "Projects opened in this period" },
      { title: "Boosts sent", value: countText(publicBoosts, boostsCapped), detail: boostsCapped ? "Counted from the first 1,000 rows" : "Boosts on public Hearths" },
      { title: "Merged pull requests", value: countText(merged, prsCapped), detail: prsCapped ? "Counted from the first 1,000 rows" : "Contribution records merged" },
    ],
    credit: "Counts from Sparkz public Hearths. Hidden and pending Hearths are left out.",
  };
}

// ---- WaveWarZ (public wavewarz.info API) ------------------------------------------------

const wwStats = z.object({
  volume: z.object({ totalSol: z.number() }),
  artistPayouts: z.object({ totalSol: z.number() }),
  traderClaims: z.object({ withdrawalCount: z.number() }),
  battles: z.object({ total: z.number(), mainEvents: z.number(), quickBattles: z.number(), communityBattles: z.number() }),
});
// Only the timestamp is read from battle rows; names, wallets and links are never kept.
const wwBattles = z.object({ battles: z.array(z.object({ createdAt: z.string().nullable().optional() })) });

const WW_LIMIT = 200;

async function wavewarzSection(fetchFn: FetchLike, period: CommunityConfig["period"]): Promise<RewindzSection> {
  const [stats, battles] = await Promise.all([
    getJson(fetchFn, "https://wavewarz.info/api/public/stats", wwStats),
    getJson(fetchFn, `https://wavewarz.info/api/public/battles?limit=${WW_LIMIT}`, wwBattles),
  ]);
  const inRange = battles.battles.filter((b) => inPeriod(b.createdAt, period)).length;
  // The list is newest first and capped, so the count is complete only when the window reaches the period start.
  const dates = battles.battles.map((b) => Date.parse(b.createdAt ?? "")).filter(Number.isFinite);
  // A row with no readable timestamp cannot be placed in or out of the period, so the count is a lower bound.
  const undated = battles.battles.length - dates.length;
  const reachesStart = battles.battles.length < WW_LIMIT || (dates.length > 0 && Math.min(...dates) <= Date.parse(period.start));
  const complete = undated === 0 && reachesStart;
  return {
    source: "wavewarz-info",
    heading: "On WaveWarZ",
    status: "ok",
    cards: [
      {
        title: "Battles this period",
        value: `${complete ? "" : "At least "}${num(inRange)}`,
        detail: complete ? "Battles started in this period" : `Counted from the latest ${WW_LIMIT} battles`,
      },
      { title: "Battles all time", value: num(stats.battles.total), detail: `${num(stats.battles.mainEvents)} main events, ${num(stats.battles.quickBattles)} quick, ${num(stats.battles.communityBattles)} community` },
      { title: "Trading volume all time", value: `${num(stats.volume.totalSol, 1)} SOL`, detail: "All time, not limited to this period" },
      { title: "Trader withdrawals all time", value: num(stats.traderClaims.withdrawalCount), detail: "Claims paid out onchain" },
      { title: "Artist payouts all time", value: `${num(stats.artistPayouts.totalSol, 1)} SOL`, detail: "Paid to artists automatically" },
    ],
    credit: "Data from the WaveWarZ public API at wavewarz.info.",
  };
}

// ---- WaveStation (public wavezstation.com discover feed) --------------------------------

// Each song is read as unknown and checked field by field below, so one malformed song
// cannot blank the section and a missing value is never treated as zero.
const wsFeed = z.object({ songs: z.array(z.unknown()) });
const wsSong = z.object({
  created_at: z.string().refine((v) => Number.isFinite(Date.parse(v))),
  supporter_count: z.number().int().nonnegative(),
  pool_total_usdc_wei: z.string().regex(/^\d+$/),
});

// The feed honours ?limit (checked 2026-12-03: limit=20 returned 20 songs; 40, 100 and 5000
// all returned the same 39) and ignores offset and page. A response as long as the limit
// may be truncated.
export const WS_LIMIT = 1000;

async function wavezstationSection(fetchFn: FetchLike, period: CommunityConfig["period"]): Promise<RewindzSection> {
  const feed = await getJson(fetchFn, `https://www.wavezstation.com/api/discover?limit=${WS_LIMIT}`, wsFeed);
  const valid: z.infer<typeof wsSong>[] = [];
  let leftOut = 0;
  for (const raw of feed.songs) {
    const parsed = wsSong.safeParse(raw);
    if (parsed.success) valid.push(parsed.data);
    else leftOut += 1;
  }
  const songs = valid.filter((song) => inPeriod(song.created_at, period));
  const supporters = songs.reduce((sum, song) => sum + song.supporter_count, 0);
  // USDC has 6 decimals; the wei string is parsed as BigInt to avoid float drift.
  const wei = songs.reduce((sum, song) => sum + BigInt(song.pool_total_usdc_wei), 0n);
  const usdc = Number(wei) / 1_000_000;
  const capped = feed.songs.length >= WS_LIMIT;
  const lower = capped || leftOut > 0;
  const prefix = lower ? "At least " : "";
  const note = leftOut > 0 ? `${num(leftOut)} song${leftOut === 1 ? "" : "s"} left out for missing data` : capped ? `Counted from the first ${num(WS_LIMIT)} songs` : "";
  const withNote = (detail: string) => (note ? `${detail}. ${note}` : detail);
  return {
    source: "wavezstation",
    heading: "On WaveStation",
    status: "ok",
    cards: [
      { title: "Songs dropped", value: `${prefix}${num(songs.length)}`, detail: withNote("Songs in the public feed, published in this period") },
      { title: "Supporters", value: `${prefix}${num(supporters)}`, detail: withNote("Supporters across those songs") },
      { title: "Backing pooled", value: `${prefix}${num(usdc, 2)} USDC`, detail: withNote("Pooled behind those songs") },
    ],
    credit: "Counted from the songs in the public WaveStation feed at wavezstation.com. The feed has no published total to check against.",
  };
}

// ---- Loader -----------------------------------------------------------------------------

const HEADINGS: Record<SourceId, { heading: string; credit: string }> = {
  sparkz: { heading: "On Sparkz", credit: "Counts from Sparkz public Hearths." },
  "wavewarz-info": { heading: "On WaveWarZ", credit: "Data from the WaveWarZ public API at wavewarz.info." },
  wavezstation: { heading: "On WaveStation", credit: "Data from the public WaveStation song feed at wavezstation.com." },
};

export interface LoadDeps {
  fetchFn: FetchLike;
  db: () => SupabaseClient;
  /** Wraps the Sparkz database read so the page can cache it. A throw is not cached. */
  cacheSparkz?: (run: () => Promise<RewindzSection>) => Promise<RewindzSection>;
}

/** Cache key parts for the Sparkz read: the slug and both window bounds, so a changed window never reuses old counts. */
export function sparkzCacheKey(config: CommunityConfig): string[] {
  return ["rewindz-sparkz", config.slug, config.period.start, config.period.end];
}

class Uncacheable extends Error {
  section: RewindzSection;
  constructor(section: RewindzSection) { super("uncacheable"); this.section = section; }
}

/**
 * Runs the Sparkz read through a cache. An errored or empty section is thrown out of the cached
 * function (a throw is never stored) and returned to the caller uncached, so it retries next time.
 */
export async function cacheSparkzSection(
  config: CommunityConfig,
  run: () => Promise<RewindzSection>,
  cache: (fn: () => Promise<RewindzSection>, keyParts: string[]) => Promise<RewindzSection>,
): Promise<RewindzSection> {
  try {
    return await cache(async () => {
      const section = await run();
      if (section.status !== "ok" || section.cards.length === 0) throw new Uncacheable(section);
      return section;
    }, sparkzCacheKey(config));
  } catch (err) {
    if (err instanceof Uncacheable) return err.section;
    throw err;
  }
}

/** Loads every source in the config. A source that fails becomes an error section, never zeros. */
export async function loadCommunityRewindz(config: CommunityConfig, deps: LoadDeps): Promise<RewindzSection[]> {
  const run = async (source: SourceId): Promise<RewindzSection> => {
    try {
      if (source === "sparkz") {
        const read = () => sparkzSection(deps.db(), config.period);
        return await (deps.cacheSparkz ? deps.cacheSparkz(read) : read());
      }
      if (source === "wavewarz-info") return await wavewarzSection(deps.fetchFn, config.period);
      return await wavezstationSection(deps.fetchFn, config.period);
    } catch (err) {
      console.error(`rewindz.community.${config.slug}.${source}`, err instanceof Error ? err.message : "unknown error");
      return { source, ...HEADINGS[source], status: "error", cards: [], message: "This source could not load right now. Try again in a moment." };
    }
  };
  return Promise.all(config.sources.map(run));
}
