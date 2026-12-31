import { test } from "node:test";
import assert from "node:assert/strict";
import { findPlaylist, PLAYLISTS, songPageOf, songPath } from "./playlists";
import { buildQueue, upNext } from "./play-queue";

test("every playlist has songs, each once, with addresses the site can open", () => {
  for (const p of PLAYLISTS) {
    const paths = p.songs.map(songPath);
    assert.ok(paths.length > 0);
    assert.equal(new Set(paths).size, paths.length, p.slug);
    for (const path of paths) assert.match(path, /^\/listen\/[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/);
  }
});

test("a playlist is found by its address, and only by that", () => {
  assert.equal(findPlaylist("hype")?.title, "Hype");
  assert.equal(findPlaylist("nope"), null);
});

test("a playlist keeps to its own songs and starts again after the last one", () => {
  const list = ["a", "b"].map((id) => ({ id, audioUrl: `https://x/${id}` }));
  const next = upNext(buildQueue(list), "b", new Set(["a", "b"]), { shuffle: false, repeatOne: false, manual: false });
  assert.deepEqual([next?.song.id, next?.newRun], ["a", true]);
});

test("a song row gives its own page, unless Sparkz cannot play it or its Hearth is closed", () => {
  const row = { embedUrl: "https://www.songchainn.com/embed/n6a/3am", audioUrl: "https://x/3am.mp3" };
  assert.equal(songPageOf(row), "/listen/n6a/3am");
  assert.equal(songPageOf({ ...row, audioUrl: null }), null);
  assert.equal(songPageOf({ ...row, hearthHref: null }), null);
});
