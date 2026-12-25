import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient } from "@/lib/db/fake-client";
import { loadListen, loadListenOrWhy } from "@/lib/listen";
import { loadLitHearths, loadLitHearthsOrNull } from "@/lib/torches";
import { NO_SONGS_TEXT } from "@/lib/listen-state";

// Listen reads the open Hearths from the database, then the songs from SONGCHAINN's feed.
// A read that failed must never look like "no songs" (sparkz 671 review, finding 1). These
// run the real loaders against a stand-in database and a stand-in feed.

const artist = {
  id: "8", name: "FAITH", slug: "faith", image: "https://pub.example.r2.dev/faith.png", cover: null, bio: null,
  verified: true, songs: 1, plays: 100, supporters: 0, hearth_slug: "faith",
};
const song = {
  id: "56", title: "NO SEATS", artist: "FAITH", artist_slug: "faith", song_slug: "no-seats",
  audio_url: "https://pub.example.r2.dev/no-seats.wav", artwork: "https://pub.example.r2.dev/no-seats.jpg",
  plays: 838, supporters: 1,
};
const feeds: Record<string, unknown> = {
  "/feed/artists.json": { artists: [artist] },
  "/feed/faith.json": { artist, songs: [song] },
  "/feed/signal.json": {
    updated_at: "2026-12-24T00:00:00Z", top10: [{ ...song, rank: 1, plays_week: 5, hearth_slug: "faith" }],
    moments: [], plays_week: 5, plays_total: 838,
  },
};
const feed = (bodies: Record<string, unknown>) => async (url: string) => {
  const body = bodies[new URL(url).pathname];
  return body ? new Response(JSON.stringify(body)) : new Response("", { status: 500 });
};

const hearth = (slug: string) => ({
  id: `id-${slug}`, slug, name: slug.toUpperCase(), type: "creator", status: "spark", bio: null, owner_fid: 1, owner_wallet: null,
  metadata: { partner: "songchainn" }, economic_config: {}, created_at: "2026-11-01T00:00:00Z",
});

// A database whose every read comes back { data: null, error }, the way supabase-js and the
// Neon builder both answer a failed read: no throw.
function failingClient() {
  const chain: Record<string, unknown> = {
    then: (res: (v: unknown) => unknown) => res({ data: null, error: { message: "db down" } }),
  };
  for (const method of ["select", "eq", "or", "order", "limit"]) chain[method] = () => chain;
  return { from: () => chain };
}
const throwingClient = () => ({ from: () => { throw new Error("db down"); } });

const none = new Set<string>();
afterEach(() => setServiceClientForTests(null));

test("failed read: a database error is 'failed', and the words are not 'No songs to play here yet'", async () => {
  for (const client of [failingClient(), throwingClient()]) {
    setServiceClientForTests(client);
    // The feed is up and has songs, so only the database read can be the reason.
    const got = await loadListenOrWhy(none, feed(feeds));
    assert.equal(got, "failed");
    assert.equal(NO_SONGS_TEXT[got as "failed"], "The songs did not load. Try again in a minute.");
    assert.notEqual(NO_SONGS_TEXT[got as "failed"], NO_SONGS_TEXT.empty);
  }
});

test("failed read: the other callers do not crash; /api/listen gets null and a Torch page gets an empty list", async () => {
  for (const client of [failingClient(), throwingClient()]) {
    setServiceClientForTests(client);
    assert.equal(await loadListen(none), null);
    assert.equal(await loadLitHearthsOrNull("songchainn", none), null);
    assert.deepEqual(await loadLitHearths("songchainn", none), []);
  }
});

test("failed read: a feed that is down is 'failed' too", async () => {
  setServiceClientForTests(fakeClient({ hearths: [hearth("faith")] }));
  assert.equal(await loadListenOrWhy(none, feed({})), "failed");
});

test("truly empty: the database was read and no artist's Hearth is open, so it is 'empty'", async () => {
  setServiceClientForTests(fakeClient({ hearths: [] }));
  assert.deepEqual(await loadLitHearthsOrNull("songchainn", none), []);
  assert.equal(await loadListenOrWhy(none, feed(feeds)), "empty");
});

test("normal: an open Hearth with songs gives the songs", async () => {
  setServiceClientForTests(fakeClient({ hearths: [hearth("faith")] }));
  const got = await loadListenOrWhy(none, feed(feeds));
  assert.ok(typeof got !== "string", `got ${String(got)}`);
  assert.deepEqual(got.artists.map((a) => [a.name, a.href, a.songs.map((s) => s.id)]), [["FAITH", "/c/faith", ["56"]]]);
  assert.deepEqual(got.top.map((s) => s.id), ["56"]);
});
