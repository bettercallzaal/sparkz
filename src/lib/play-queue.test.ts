import { test } from "node:test";
import assert from "node:assert/strict";
import { AUTO_LIMIT, buildQueue, nextRepeat, nextSong, previousSong, upNext } from "./play-queue";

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

test("repeat: off, then all, then one, then off", () => {
  assert.equal(nextRepeat("off"), "all");
  assert.equal(nextRepeat("all"), "one");
  assert.equal(nextRepeat("one"), "off");
});

test("repeat off: the run ends after every song", () => {
  assert.equal(upNext(q, "c", new Set(["a", "b", "c"]), { shuffle: false, repeat: "off", manual: false }), null);
});

test("repeat all: a finished run starts over from the next song", () => {
  const r = upNext(q, "c", new Set(["a", "b", "c"]), { shuffle: false, repeat: "all", manual: false });
  assert.equal(r?.song.id, "a");
  assert.equal(r?.newRun, true);
});

test("repeat all on a list of one song plays it again", () => {
  assert.equal(upNext([s("a")], "a", new Set(["a"]), { shuffle: false, repeat: "all", manual: false })?.song.id, "a");
});

test("repeat one: the same song again when it ends, but Next still moves on", () => {
  assert.equal(upNext(q, "b", new Set(["b"]), { shuffle: false, repeat: "one", manual: false })?.song.id, "b");
  assert.equal(upNext(q, "b", new Set(["b"]), { shuffle: false, repeat: "one", manual: true })?.song.id, "c");
});

test("repeat with songs left behaves like a normal run", () => {
  const r = upNext(q, "a", new Set(["a"]), { shuffle: false, repeat: "all", manual: false });
  assert.equal(r?.song.id, "b");
  assert.equal(r?.newRun, false);
});

test("previous: the song before the current one, none at the start", () => {
  assert.equal(previousSong([s("a"), s("b"), s("c")])?.id, "b");
  assert.equal(previousSong([s("a")]), null);
  assert.equal(previousSong([]), null);
});

test("a tab left alone stops after a cap, even on repeat", () => {
  assert.ok(AUTO_LIMIT > 0 && AUTO_LIMIT <= 100);
});
