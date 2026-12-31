import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkVolumeWorks, readVolume, VOLUME_KEY } from "./useSongAudio";

// Zaal, 21 Dec 2026: "we need a volume on the sparkz", and a song already backed must say
// Backed when the page opens, not only after another tap.

test("readVolume keeps a stored level from 0 to 1 and falls back to full volume", () => {
  assert.equal(VOLUME_KEY, "sparkz:volume");
  assert.equal(readVolume(null), 1);
  assert.equal(readVolume(""), 1);
  assert.equal(readVolume("0"), 0);
  assert.equal(readVolume("0.35"), 0.35);
  assert.equal(readVolume("1"), 1);
  assert.equal(readVolume("1.5"), 1);
  assert.equal(readVolume("-0.2"), 1);
  assert.equal(readVolume("loud"), 1);
});

test("the slider shows only where the page can really change the volume", () => {
  const seen = (a: { volume: number }, settle: () => void = () => {}) => {
    let works: boolean | null = null;
    checkVolumeWorks(a, (w) => { works = w; }, (fn) => { settle(); fn(); });
    return works;
  };
  assert.equal(seen({ volume: 1 }), true);
  assert.equal(seen({ volume: 0 }), true);
  // An iPhone: the level never moves, or moves and snaps back a moment later.
  assert.equal(seen({ get volume() { return 1; }, set volume(_v: number) {} }), false);
  const late = { volume: 1 };
  assert.equal(seen(late, () => { late.volume = 1; }), false);
  assert.match(songs, /if \(!player\.volumeWorks\) return null;/);
});

const songs = readFileSync(new URL("./SongchainnSongs.tsx", import.meta.url), "utf8");
const bar = readFileSync(new URL("./SongSheet.tsx", import.meta.url), "utf8");
const audio = readFileSync(new URL("./useSongAudio.ts", import.meta.url), "utf8");

test("the player bar has a volume slider wired to the player", () => {
  assert.match(bar, /<VolumeControl player=\{player\} \/>/);
  assert.match(songs, /aria-label="Volume"/);
  assert.match(songs, /player\.setVolume\(Number\(e\.target\.value\)\)/);
  assert.match(audio, /a\.volume = vol\.current;/);
  assert.match(audio, /localStorage\.setItem\(VOLUME_KEY/);
});
