import { test } from "node:test";
import assert from "node:assert/strict";
import { buildQueue, nextSong } from "./play-queue";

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
