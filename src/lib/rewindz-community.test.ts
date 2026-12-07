import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeClient } from "@/lib/db/fake-client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ROW_CAP, WS_LIMIT, COMMUNITY_CONFIGS, getCommunityConfig, inPeriod, loadCommunityRewindz, type CommunityConfig, type FetchLike, type RewindzSection } from "./rewindz-community";

const stats = {
  volume: { totalSol: 1023.8929 }, artistPayouts: { totalSol: 16.2525 }, traderClaims: { withdrawalCount: 3716 },
  battles: { total: 1755, mainEvents: 67, quickBattles: 1514, communityBattles: 38 },
};
const wallet = "WALLET_SHOULD_NEVER_APPEAR_0000000000000000";
const battles = { battles: [
  { createdAt: "2026-12-03T04:57:53Z", launcherWallet: wallet, artist1: { wallet } },
  { createdAt: "2026-03-10T00:00:00Z" },
  { createdAt: "2025-12-31T23:59:59Z" },
] };
const songs = { songs: [
  { created_at: "2026-11-20T16:30:16Z", supporter_count: 3, pool_total_usdc_wei: "13000000" },
  { created_at: "2026-11-18T17:08:36Z", supporter_count: 5, pool_total_usdc_wei: "30000000" },
  { created_at: "2025-06-01T00:00:00Z", supporter_count: 99, pool_total_usdc_wei: "999000000" },
] };

function feed(routes: Record<string, unknown>, failing: string[] = []): FetchLike {
  return async (url) => {
    if (failing.some((f) => url.includes(f))) return { ok: false, json: async () => ({}) };
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key) throw new Error(`unexpected url ${url}`);
    return { ok: true, json: async () => routes[key] };
  };
}

const noDb = () => { throw new Error("db not expected"); };

test("the three configs exist, with distinct slugs and one source each", () => {
  assert.deepEqual(Object.keys(COMMUNITY_CONFIGS).sort(), ["wavestation", "wavewarz", "zao"]);
  assert.equal(getCommunityConfig("nope"), null);
  assert.equal(getCommunityConfig("__proto__"), null);
});

test("period check is half-open", () => {
  const p = { start: "2026-01-01", end: "2027-01-01" };
  assert.equal(inPeriod("2026-01-01T00:00:00Z", p), true);
  assert.equal(inPeriod("2027-01-01T00:00:00Z", p), false);
  assert.equal(inPeriod(null, p), false);
});

test("WaveWarZ config with data: counts in period, no wallets leave the loader", async () => {
  const sections = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavewarz, {
    fetchFn: feed({ "/api/public/stats": stats, "/api/public/battles": battles }), db: noDb,
  });
  assert.equal(sections.length, 1);
  const [s] = sections;
  assert.equal(s.status, "ok");
  assert.equal(s.cards.find((c) => c.title === "Battles this period")?.value, "2");
  assert.equal(s.cards.find((c) => c.title === "Battles all time")?.value, "1,755");
  assert.equal(s.cards.find((c) => c.title === "Trading volume all time")?.value, "1,023.9 SOL");
  assert.equal(JSON.stringify(sections).includes(wallet), false);
});

test("WaveWarZ: a battle with no timestamp under the limit makes the count a lower bound", async () => {
  const withNull = { battles: [{ createdAt: "2026-12-01T00:00:00Z" }, { createdAt: null }] };
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavewarz, {
    fetchFn: feed({ "/api/public/stats": stats, "/api/public/battles": withNull }), db: noDb,
  });
  assert.equal(s.cards[0].value, "At least 1");
});

test("WaveWarZ: a battle with no createdAt key at all under the limit makes the count a lower bound", async () => {
  const noKey = { battles: [{ createdAt: "2026-12-01T00:00:00Z" }, {}] };
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavewarz, {
    fetchFn: feed({ "/api/public/stats": stats, "/api/public/battles": noKey }), db: noDb,
  });
  assert.equal(s.cards[0].value, "At least 1");
});

test("WaveWarZ: an invalid battle timestamp under the limit makes the count a lower bound", async () => {
  const badDate = { battles: [{ createdAt: "2026-12-01T00:00:00Z" }, { createdAt: "not-a-date" }] };
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavewarz, {
    fetchFn: feed({ "/api/public/stats": stats, "/api/public/battles": badDate }), db: noDb,
  });
  assert.ok(s.cards[0].value.startsWith("At least"), `expected a lower bound, got "${s.cards[0].value}"`);
});

test("WaveWarZ: all timestamps present and under the limit stays exact", async () => {
  const clean = { battles: [{ createdAt: "2026-12-01T00:00:00Z" }, { createdAt: "2026-12-02T00:00:00Z" }] };
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavewarz, {
    fetchFn: feed({ "/api/public/stats": stats, "/api/public/battles": clean }), db: noDb,
  });
  assert.equal(s.cards[0].value, "2");
});

test("WaveWarZ battle count says 'At least' when the window does not reach the period start", async () => {
  const full = { battles: Array.from({ length: 200 }, () => ({ createdAt: "2026-12-01T00:00:00Z" })) };
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavewarz, {
    fetchFn: feed({ "/api/public/stats": stats, "/api/public/battles": full }), db: noDb,
  });
  assert.equal(s.cards[0].value, "At least 200");
});

test("WaveStation config with data: only songs inside the period count", async () => {
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavestation, {
    fetchFn: feed({ "wavezstation.com/api/discover": songs }), db: noDb,
  });
  assert.deepEqual(s.cards.map((c) => c.value), ["2", "8", "43 USDC"]);
});

test("ZAO config reads only public Hearths and boosts on public Hearths", async () => {
  const db = fakeClient({
    hearths: [
      { id: "pub", created_at: "2026-02-03T00:00:00Z", metadata: {} },
      { id: "pending", created_at: "2026-02-04T00:00:00Z", metadata: { review: "pending" } },
      { id: "old-pub", created_at: "2025-11-01T00:00:00Z", metadata: { review: "approved" } },
    ],
    hearth_backers: [
      { id: "b1", hearth_id: "pub", kind: "boost", created_at: "2026-02-03T00:00:00Z" },
      { id: "b2", hearth_id: "pending", kind: "boost", created_at: "2026-02-05T00:00:00Z" },
      { id: "b3", hearth_id: "old-pub", kind: "boost", created_at: "2026-02-06T00:00:00Z" },
      { id: "b4", hearth_id: "pub", kind: "boost", created_at: "2025-12-31T23:59:59.000Z" },
      { id: "b5", hearth_id: "pub", kind: "spark", created_at: "2026-02-06T00:00:00Z" },
    ],
    contribution_records: [{ id: "pr1", merged_at: "2026-02-04T00:00:00Z" }, { id: "pr2", merged_at: "2027-01-01T00:00:00Z" }],
  }) as unknown as SupabaseClient;
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.zao, { fetchFn: feed({}), db: () => db });
  assert.equal(s.status, "ok");
  assert.deepEqual(s.cards.map((c) => c.value), ["1", "2", "1"]);
});

test("a config with no sources yields no sections, so the page shows its honest empty note", async () => {
  const empty: CommunityConfig = { ...COMMUNITY_CONFIGS.zao, slug: "empty", sources: [] };
  assert.deepEqual(await loadCommunityRewindz(empty, { fetchFn: feed({}), db: noDb }), []);
  assert.ok(empty.emptyNote.length > 0);
});

test("a failing source becomes an error section, never zeros", async () => {
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavewarz, {
    fetchFn: feed({ "/api/public/stats": stats }, ["/api/public/battles"]), db: noDb,
  });
  assert.equal(s.status, "error");
  assert.deepEqual(s.cards, []);
  assert.match(s.message ?? "", /could not load/);
});

test("a source with an unexpected shape is an error, not an empty recap", async () => {
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavestation, {
    fetchFn: feed({ "wavezstation.com/api/discover": { songs: "nope" } }), db: noDb,
  });
  assert.equal(s.status, "error");
});

test("a source that exists but has no rows in the period shows zeros it actually measured", async () => {
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavestation, {
    fetchFn: feed({ "wavezstation.com/api/discover": { songs: [] } }), db: noDb,
  });
  assert.equal(s.status, "ok");
  assert.deepEqual(s.cards.map((c) => c.value), ["0", "0", "0 USDC"]);
});

test("Sparkz counts that reach the row cap are shown as a lower bound, not exact", async () => {
  const many = <T,>(make: (i: number) => T) => Array.from({ length: ROW_CAP }, (_, i) => make(i));
  const db = fakeClient({
    hearths: many((i) => ({ id: `h${i}`, created_at: "2026-02-03T00:00:00.000Z", metadata: {} })),
    hearth_backers: many((i) => ({ id: `b${i}`, hearth_id: "h0", kind: "boost", created_at: "2026-02-03T00:00:00.000Z" })),
    contribution_records: many((i) => ({ id: `p${i}`, merged_at: "2026-02-04T00:00:00.000Z" })),
  }) as unknown as SupabaseClient;
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.zao, { fetchFn: feed({}), db: () => db });
  assert.deepEqual(s.cards.map((c) => c.value), ["At least 1,000", "At least 1,000", "At least 1,000"]);
});

const ws = (songsList: unknown[]) => feed({ "wavezstation.com/api/discover": { songs: songsList } });
const goodSong = { created_at: "2026-11-20T16:30:16Z", supporter_count: 3, pool_total_usdc_wei: "13000000" };

test("WaveStation: a song with a null metric is left out and the totals say so, never zero", async () => {
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavestation, {
    fetchFn: ws([goodSong, { ...goodSong, supporter_count: null }]), db: noDb,
  });
  assert.deepEqual(s.cards.map((c) => c.value), ["At least 1", "At least 3", "At least 13 USDC"]);
  assert.match(s.cards[0].detail, /1 song left out for missing data/);
});

test("WaveStation: a song with a missing timestamp is left out and the totals say so", async () => {
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavestation, {
    fetchFn: ws([goodSong, { supporter_count: 5, pool_total_usdc_wei: "1000000" }, { ...goodSong, created_at: null }]), db: noDb,
  });
  assert.equal(s.cards[0].value, "At least 1");
  assert.match(s.cards[0].detail, /2 songs left out for missing data/);
});

test("WaveStation: a feed as long as the limit is a lower bound, not exact", async () => {
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavestation, {
    fetchFn: ws(Array.from({ length: WS_LIMIT }, () => goodSong)), db: noDb,
  });
  assert.equal(s.cards[0].value, "At least 1,000");
  assert.match(s.cards[0].detail, /Counted from the first 1,000 songs/);
});

test("WaveStation: a clean feed below the limit stays exact", async () => {
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.wavestation, { fetchFn: ws([goodSong]), db: noDb });
  assert.deepEqual(s.cards.map((c) => c.value), ["1", "3", "13 USDC"]);
});

test("Sparkz boosts are a lower bound when the Hearth lookup itself reaches the row cap", async () => {
  const rows = (table: string): unknown[] => {
    if (table === "hearths") return [];
    if (table === "hearth_backers") return [{ hearth_id: "h1" }];
    return [];
  };
  // A stub whose Hearth-id lookup answers with ROW_CAP rows while the boosts query has one.
  const query = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "gt", "lt"]) q[m] = () => q;
    q.in = () => Promise.resolve({ data: Array.from({ length: ROW_CAP }, (_, i) => ({ id: i === 0 ? "h1" : `x${i}`, metadata: {} })), error: null });
    q.then = (resolve: (v: unknown) => unknown) => resolve({ data: rows(table), error: null });
    return q;
  };
  const db = { from: query } as unknown as SupabaseClient;
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.zao, { fetchFn: feed({}), db: () => db });
  assert.equal(s.cards[1].value, "At least 1");
});

test("Sparkz boosts on many Hearths are looked up in chunks and stay exact below the cap", async () => {
  const db = fakeClient({
    hearths: Array.from({ length: 450 }, (_, i) => ({ id: `h${i}`, created_at: "2025-01-01T00:00:00.000Z", metadata: {} })),
    hearth_backers: Array.from({ length: 450 }, (_, i) => ({ id: `b${i}`, hearth_id: `h${i}`, kind: "boost", created_at: "2026-02-03T00:00:00.000Z" })),
    contribution_records: [],
  }) as unknown as SupabaseClient;
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.zao, { fetchFn: feed({}), db: () => db });
  assert.equal(s.cards[1].value, "450");
});

test("the Sparkz database read goes through the cache wrapper and a cached section skips the database", async () => {
  let dbCalls = 0;
  const db = () => { dbCalls++; throw new Error("db should not be read on a cache hit"); };
  const cached = { source: "sparkz", heading: "cached", status: "ok", cards: [], credit: "c" } as unknown as import("./rewindz-community").RewindzSection;
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.zao, { fetchFn: feed({}), db, cacheSparkz: async () => cached });
  assert.equal(s, cached);
  assert.equal(dbCalls, 0);
});

test("a Sparkz read that throws inside the cache wrapper still becomes an error section", async () => {
  const [s] = await loadCommunityRewindz(COMMUNITY_CONFIGS.zao, {
    fetchFn: feed({}), db: noDb, cacheSparkz: (run) => run(),
  });
  assert.equal(s.status, "error");
});

test("two windows for the same slug get different cache keys", async () => {
  const { sparkzCacheKey } = await import("./rewindz-community");
  const a = COMMUNITY_CONFIGS.zao;
  const b = { ...a, period: { ...a.period, end: "2027-06-01" } };
  const c = { ...a, period: { ...a.period, start: "2026-02-01" } };
  assert.notDeepEqual(sparkzCacheKey(a), sparkzCacheKey(b));
  assert.notDeepEqual(sparkzCacheKey(a), sparkzCacheKey(c));
  assert.deepEqual(sparkzCacheKey(a), sparkzCacheKey({ ...a }));
});

test("errored and empty Sparkz sections are never stored, ok sections are", async () => {
  const { cacheSparkzSection } = await import("./rewindz-community");
  const store = new Map<string, RewindzSection>();
  const cache = async (fn: () => Promise<RewindzSection>, key: string[]) => {
    const k = key.join("|");
    const hit = store.get(k);
    if (hit) return hit;
    const v = await fn();
    store.set(k, v);
    return v;
  };
  const mk = (status: "ok" | "error", n: number) => ({ source: "sparkz", heading: "h", status, cards: Array.from({ length: n }, () => ({})), credit: "c" }) as unknown as RewindzSection;
  const cfg = COMMUNITY_CONFIGS.zao;
  assert.equal((await cacheSparkzSection(cfg, async () => mk("error", 0), cache)).status, "error");
  assert.equal((await cacheSparkzSection(cfg, async () => mk("ok", 0), cache)).cards.length, 0);
  assert.equal(store.size, 0);
  await cacheSparkzSection(cfg, async () => mk("ok", 3), cache);
  assert.equal(store.size, 1);
});
