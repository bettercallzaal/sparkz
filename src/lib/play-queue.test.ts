import { test } from "node:test";
import assert from "node:assert/strict";
import { buildQueue, mixArtists, nextSong, previousSong, retryDelayMs, upNext } from "./play-queue";

const s = (id: string, audioUrl: string | null = `https://x/${id}`) => ({ id, audioUrl });
const q = [s("a"), s("b"), s("c")];
const ids = (list: { id: string }[]) => list.map((x) => x.id);

test("queue: the tapped list comes first, each song once, only songs Sparkz can play", () => {
  assert.deepEqual(ids(buildQueue([s("b"), s("e", null)], [s("a"), s("b"), s("c")])), ["b", "a", "c"]);
});

test("in order: the next song follows the current one", () => {
  assert.equal(nextSong(q, "a", new Set(["a"]), false)?.id, "b");
});

test("in order: after the last song it comes round to the ones not yet heard", () => {
  assert.equal(nextSong(q, "c", new Set(["c"]), false)?.id, "a");
});

test("a run stops once every song has played", () => {
  assert.equal(nextSong(q, "b", new Set(["a", "b", "c"]), false), null);
  assert.equal(nextSong(q, "b", new Set(["a", "b", "c"]), true), null);
});

test("shuffle: picks only among songs not yet played, never the current one", () => {
  const played = new Set(["a"]);
  assert.equal(nextSong(q, "a", played, true, () => 0)?.id, "b");
  assert.equal(nextSong(q, "a", played, true, () => 0.999)?.id, "c");
});

test("a song missing from the queue starts from the first unplayed one", () => {
  assert.equal(nextSong(q, "gone", new Set(), false)?.id, "a");
});

test("an empty queue has no next song", () => {
  assert.equal(nextSong([], "a", new Set(), true), null);
});

const on = { shuffle: false, repeatOne: false, manual: false };

test("the music never ends: after every song, a new run starts from the next one", () => {
  const r = upNext(q, "c", new Set(["a", "b", "c"]), on);
  assert.equal(r?.song.id, "a");
  assert.equal(r?.newRun, true);
});

test("500 songs in a row, in order and on shuffle, never stop and never repeat back to back", () => {
  for (const shuffle of [false, true]) {
    let at = "a";
    let played = new Set([at]);
    for (let i = 0; i < 500; i++) {
      const r = upNext(q, at, played, { ...on, shuffle });
      assert.ok(r);
      assert.notEqual(r.song.id, at);
      if (r.newRun) played = new Set();
      at = r.song.id;
      played.add(at);
    }
  }
});

test("a list of one song plays it again", () => {
  assert.equal(upNext([s("a")], "a", new Set(["a"]), on)?.song.id, "a");
});

test("repeat one: the same song again when it ends, but Next still moves on", () => {
  assert.equal(upNext(q, "b", new Set(["b"]), { ...on, repeatOne: true })?.song.id, "b");
  assert.equal(upNext(q, "b", new Set(["b"]), { ...on, repeatOne: true, manual: true })?.song.id, "c");
});

test("a run with songs left carries on", () => {
  const r = upNext(q, "a", new Set(["a"]), on);
  assert.equal(r?.song.id, "b");
  assert.equal(r?.newRun, false);
});

test("nothing playable: nothing next", () => {
  assert.equal(upNext([], "a", new Set(), on), null);
});

test("mixed: one song from each artist in turn", () => {
  assert.deepEqual(mixArtists([["a1", "a2", "a3"], ["b1"], ["c1", "c2"]]), ["a1", "b1", "c1", "a2", "c2", "a3"]);
  assert.deepEqual(mixArtists([]), []);
});

test("a song that will not load: wait longer each time, 30 seconds at most", () => {
  assert.deepEqual([0, 1, 2, 5, 500].map(retryDelayMs), [1000, 2000, 4000, 30000, 30000]);
});

test("previous: the song before the current one, none at the start", () => {
  assert.equal(previousSong([s("a"), s("b"), s("c")])?.id, "b");
  assert.equal(previousSong([s("a")]), null);
  assert.equal(previousSong([]), null);
});
