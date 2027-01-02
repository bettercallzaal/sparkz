import { test } from "node:test";
import assert from "node:assert/strict";
import type { SongRow } from "@/app/_components/SongchainnSongs";
import { randomSongs } from "./random-songs";

const song = (id: string, audioUrl: string | null = `https://audio.example/${id}.mp3`) => ({ id, audioUrl }) as unknown as SongRow;
const ids = (list: SongRow[]) => list.map((s) => s.id);

test("every playable song is in the order once, and a repeat is dropped", () => {
  const out = ids(randomSongs([song("a"), song("b"), song("a"), song("c")], null));
  assert.deepEqual([...out].sort(), ["a", "b", "c"]);
});

test("a song Sparkz cannot play itself is left out", () => {
  assert.deepEqual(ids(randomSongs([song("a"), song("b", null)], null)), ["a"]);
});

test("the song that is on never comes first, whatever the draw", () => {
  for (const draw of [0, 0.2, 0.5, 0.8, 0.999]) {
    for (const now of ["a", "b", "c"]) {
      const out = ids(randomSongs([song("a"), song("b"), song("c")], now, () => draw));
      assert.notEqual(out[0], now);
      assert.equal(out.length, 3);
    }
  }
});

test("any song can come first", () => {
  const first = new Set<string>();
  for (let i = 0; i < 300; i++) first.add(randomSongs([song("a"), song("b"), song("c")], null)[0].id);
  assert.equal(first.size, 3);
});

test("one song still plays, and none gives an empty list", () => {
  assert.deepEqual(ids(randomSongs([song("a")], "a")), ["a"]);
  assert.deepEqual(randomSongs([], null), []);
});
