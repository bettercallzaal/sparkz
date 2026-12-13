import { test } from "node:test";
import assert from "node:assert/strict";
import {
  artistForHearth,
  formatCount,
  glowingHearths,
  loadScArtist,
  loadScArtists,
  loadScSignal,
  songEmbedUrl,
  songPageUrl,
} from "./songchainn-feed";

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
  assert.equal(asked, "https://www.songchainn.xyz/feed/faith.json");
  assert.equal(one?.songs[0].title, "NO SEATS");
  let called = false;
  assert.equal(await loadScArtist("../admin", async () => { called = true; return new Response("{}"); }), null);
  assert.equal(called, false);
});

test("player and page addresses are rebuilt on songchainn.xyz, not taken as sent", async () => {
  const one = await loadScArtist("faith", answer({ artist, songs: [{ ...song, embed_url: "https://evil.example/x", page_url: "https://evil.example/y" }] }));
  const s = one!.songs[0];
  assert.equal(songEmbedUrl(s), "https://www.songchainn.xyz/embed/faith/no-seats");
  assert.equal(songPageUrl(s), "https://www.songchainn.xyz/faith/no-seats");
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

test("streams read the way SONGCHAINN shows them", () => {
  assert.equal(formatCount(310), "310");
  assert.equal(formatCount(1756), "1.8K");
  assert.equal(formatCount(30251), "30K");
  assert.equal(formatCount(268318), "268K");
  assert.equal(formatCount(1_200_000), "1.2M");
});
