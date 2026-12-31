import { test } from "node:test";
import assert from "node:assert/strict";
import {
  artistForHearth,
  formatCount,
  glowingHearths,
  LISTEN_PER_ARTIST,
  loadListenArtists,
  loadScArtist,
  loadScArtists,
  loadScSignal,
  pulsesText,
  songEmbedUrl,
} from "./songchainn-feed";
import { SONGCHAINN_SITE } from "./songchainn-site";

const artist = {
  id: "8",
  name: "FAITH",
  slug: "faith",
  image: "https://pub.example.r2.dev/faith.png",
  cover: null,
  bio: "Soulful energy.",
  verified: true,
  songs: 7,
  plays: 10508,
  supporters: 3,
  page_url: "https://songchainn.xyz/faith",
  hearth_slug: "faith",
};
const song = {
  id: "56",
  title: "NO SEATS",
  artist: "FAITH",
  artist_slug: "faith",
  song_slug: "no-seats",
  audio_url: "https://pub.example.r2.dev/no-seats.wav",
  artwork: "https://pub.example.r2.dev/no-seats.jpg",
  page_url: "https://songchainn.xyz/faith/no-seats",
  embed_url: "https://songchainn.xyz/embed/faith/no-seats",
  coin: null,
  plays: 838,
  supporters: 1,
};

const answer = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

test("reads every artist's profile", async () => {
  const artists = await loadScArtists(answer({ artists: [artist] }));
  assert.equal(artists?.length, 1);
  assert.equal(artists?.[0].image, artist.image);
  assert.equal(artistForHearth("faith", artists)?.name, "FAITH");
  assert.equal(artistForHearth("nobody", artists), null);
});

test("a cover with an apostrophe in its name is shown, with the apostrophe made safe", async () => {
  const artists = await loadScArtists(answer({ artists: [{ ...artist, cover: "https://x.test/style'up.png", image: 'https://x.test/a"b.png' }] }));
  assert.equal(artists?.[0].cover, "https://x.test/style%27up.png");
  assert.equal(artists?.[0].image, null);
});

test("a picture that is not https is dropped, never shown", async () => {
  const artists = await loadScArtists(answer({ artists: [{ ...artist, image: "javascript:alert(1)", cover: "http://x.test/c.png" }] }));
  assert.equal(artists?.[0].image, null);
  assert.equal(artists?.[0].cover, null);
});

test("a bad row is left out, the rest still show", async () => {
  const artists = await loadScArtists(answer({ artists: [artist, { ...artist, slug: "../etc" }, { name: 3 }] }));
  assert.deepEqual(artists?.map((a) => a.slug), ["faith"]);
});

test("a failed read is null, never an empty list", async () => {
  assert.equal(await loadScArtists(answer({ error: "down" }, 503)), null);
  assert.equal(await loadScArtists(async () => { throw new Error("offline"); }), null);
  assert.equal(await loadScSignal(answer("not json at all")), null);
});

test("one artist with their songs; an unsafe slug is never fetched", async () => {
  let asked = "";
  const one = await loadScArtist("faith", async (url) => {
    asked = url;
    return new Response(JSON.stringify({ artist, songs: [song] }));
  });
  assert.equal(asked, `${SONGCHAINN_SITE}/feed/faith.json`);
  assert.equal(one?.songs[0].title, "NO SEATS");
  let called = false;
  assert.equal(await loadScArtist("../admin", async () => { called = true; return new Response("{}"); }), null);
  assert.equal(called, false);
});

test("player addresses are rebuilt on SONGCHAINN's own site, not taken as sent", async () => {
  const one = await loadScArtist("faith", answer({ artist, songs: [{ ...song, embed_url: "https://evil.example/x", page_url: "https://evil.example/y" }] }));
  const s = one!.songs[0];
  assert.equal(songEmbedUrl(s), `${SONGCHAINN_SITE}/embed/faith/no-seats`);
});

test("the Hearths of today's top 10 artists glow", async () => {
  const signal = await loadScSignal(
    answer({
      top10: [
        { ...song, rank: 1, plays_week: 4, hearth_slug: "faith" },
        { ...song, id: "57", rank: 2, plays_week: 3, hearth_slug: null },
      ],
      moments: [{ kind: "release", at: "2026-12-12T10:00:00.000Z", text: "FAITH released NO SEATS", artist_slug: "faith", hearth_slug: "faith" }],
      updated_at: "2026-12-12T22:23:36.719Z",
      plays_week: 108,
      plays_total: 268318,
      live_battle: null,
    }),
  );
  assert.equal(signal?.top10.length, 2);
  assert.deepEqual([...glowingHearths(signal)], ["faith"]);
  assert.equal(glowingHearths(null).size, 0);
});

test("pulses show beside streams, and a feed without them still reads", async () => {
  const at = "2026-12-29T10:00:00.000Z";
  const signal = await loadScSignal(
    answer({
      top10: [{ ...song, rank: 1, plays_week: 4, pulses: 48 }, { ...song, id: "57", rank: 2, plays_week: 3 }],
      moments: [{ kind: "pulse", at, text: "NO SEATS was pulsed at 0:42", artist_slug: "faith" }],
      updated_at: at,
      pulses_week: 31,
    }),
  );
  assert.deepEqual(signal?.top10.map((s) => s.pulses), [48, 0]);
  assert.equal(signal?.pulses_week, 31);
  assert.equal(signal?.moments[0].text, "NO SEATS was pulsed at 0:42");
  assert.equal(pulsesText(1), "1 pulse");
  assert.equal(pulsesText(48), "48 pulses");
});

test("a moment about a song opens that song, on SONGCHAINN's own site only", async () => {
  const at = "2026-12-30T10:00:00.000Z";
  const urls = [
    "https://songchainn.com/faith/no-seats",
    "https://songchainn.com/faith",
    "https://evil.example/faith/no-seats",
    "https://songchainn.com.evil.example/faith/no-seats",
    "https://songchainn.com/faith/../admin",
    "javascript:alert(1)",
    7,
    undefined,
  ];
  const signal = await loadScSignal(
    answer({ top10: [], moments: urls.map((url) => ({ kind: "pulse", at, text: "NO SEATS was pulsed at 0:42", url })), updated_at: at }),
  );
  assert.deepEqual(signal?.moments.map((m) => m.url), [`${SONGCHAINN_SITE}/faith/no-seats`, null, null, null, null, null, null, null]);
});

test("streams read the way SONGCHAINN shows them", () => {
  assert.equal(formatCount(310), "310");
  assert.equal(formatCount(1756), "1.8K");
  assert.equal(formatCount(30251), "30K");
  assert.equal(formatCount(268318), "268K");
  assert.equal(formatCount(1_200_000), "1.2M");
});

// Zaal, 13 Dec 2026: "where are the songs" (Listen was empty).
const listenFetcher = (feeds: Record<string, unknown>) => async (url: string) => {
  const body = feeds[new URL(url).pathname];
  return body ? new Response(JSON.stringify(body)) : new Response("", { status: 500 });
};

test("listen: open Hearths only, most streamed artist first, each song once, capped per artist", async () => {
  const many = Array.from({ length: LISTEN_PER_ARTIST + 3 }, (_, i) => ({ ...song, id: `f${i}`, plays: i }));
  const collab = { ...song, id: "collab", plays: 999 };
  const rows = await loadListenArtists(
    new Set(["faith", "prp"]),
    listenFetcher({
      "/feed/artists.json": {
        artists: [
          { ...artist, plays: 10 },
          { ...artist, id: "9", name: "PRP", slug: "prp", hearth_slug: "prp", plays: 90 },
          { ...artist, id: "10", slug: "nope", hearth_slug: "nope", plays: 5000 },
        ],
      },
      "/feed/faith.json": { artist, songs: [...many, collab] },
      "/feed/prp.json": { artist: { ...artist, slug: "prp" }, songs: [{ ...song, id: "p1", plays: 50 }, collab] },
      "/feed/nope.json": { artist, songs: [{ ...song, id: "hidden", plays: 5000 }] },
    }),
  );
  assert.deepEqual(rows?.map((r) => r.hearth_slug), ["prp", "faith"]);
  assert.deepEqual(rows?.[0].songs.map((s) => s.id), ["collab", "p1"]);
  assert.equal(rows?.[1].songs.length, LISTEN_PER_ARTIST);
  assert.equal(rows?.[1].songs.some((s) => s.id === "collab"), false);
  assert.equal(rows?.[1].songs[0].id, `f${LISTEN_PER_ARTIST + 2}`);
});

test("listen: one failed artist is left out; a failed list is null", async () => {
  const one = await loadListenArtists(
    new Set(["faith", "prp"]),
    listenFetcher({ "/feed/artists.json": { artists: [artist, { ...artist, slug: "prp", hearth_slug: "prp" }] }, "/feed/faith.json": { artist, songs: [song] } }),
  );
  assert.deepEqual(one?.map((r) => r.hearth_slug), ["faith"]);
  assert.equal(await loadListenArtists(new Set(["faith"]), listenFetcher({})), null);
});

// A song shared by two artists that misses the first artist's top LISTEN_PER_ARTIST still
// shows on the second artist's row (sparkz 626 follow-up).
test("listen: a shared song outside the first artist's cap still shows on the next row", async () => {
  const many = Array.from({ length: LISTEN_PER_ARTIST }, (_, i) => ({ ...song, id: `p${i}`, plays: 1000 + i }));
  const collab = { ...song, id: "collab", plays: 5 };
  const rows = await loadListenArtists(
    new Set(["faith", "prp"]),
    listenFetcher({
      "/feed/artists.json": {
        artists: [
          { ...artist, id: "9", name: "PRP", slug: "prp", hearth_slug: "prp", plays: 90 },
          { ...artist, plays: 10 },
        ],
      },
      "/feed/prp.json": { artist: { ...artist, slug: "prp" }, songs: [...many, collab] },
      "/feed/faith.json": { artist, songs: [collab, { ...song, id: "f1", plays: 1 }] },
    }),
  );
  assert.deepEqual(rows?.map((r) => r.hearth_slug), ["prp", "faith"]);
  assert.equal(rows?.[0].songs.length, LISTEN_PER_ARTIST);
  assert.equal(rows?.[0].songs.some((s) => s.id === "collab"), false);
  assert.deepEqual(rows?.[1].songs.map((s) => s.id), ["collab", "f1"]);
});

test("listen: a song listed twice in one artist's feed shows once", async () => {
  const rows = await loadListenArtists(
    new Set(["faith"]),
    listenFetcher({
      "/feed/artists.json": { artists: [artist] },
      "/feed/faith.json": { artist, songs: [song, song, { ...song, id: "f1", plays: 1 }] },
    }),
  );
  assert.deepEqual(rows?.[0].songs.map((s) => s.id), [song.id, "f1"]);
});

// Zaal, 25 Dec 2026: searching "zao" found nothing, because the song missed its artist's cap.
test("listen: search can read every song, past the cap a row has", async () => {
  const many = Array.from({ length: LISTEN_PER_ARTIST + 3 }, (_, i) => ({ ...song, id: `f${i}`, plays: 100 + i }));
  const feeds = listenFetcher({ "/feed/artists.json": { artists: [artist] }, "/feed/faith.json": { artist, songs: [...many, { ...song, id: "new", plays: 4 }] } });
  const row = await loadListenArtists(new Set(["faith"]), feeds);
  assert.equal(row?.[0].songs.some((s) => s.id === "new"), false);
  const every = await loadListenArtists(new Set(["faith"]), feeds, Infinity);
  assert.equal(every?.[0].songs.length, LISTEN_PER_ARTIST + 4);
  assert.equal(every?.[0].songs.some((s) => s.id === "new"), true);
});
