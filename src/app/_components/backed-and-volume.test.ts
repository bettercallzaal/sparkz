import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readVolume, VOLUME_KEY } from "./useSongAudio";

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

const songs = readFileSync(new URL("./SongchainnSongs.tsx", import.meta.url), "utf8");
const bar = readFileSync(new URL("./SongBar.tsx", import.meta.url), "utf8");
const audio = readFileSync(new URL("./useSongAudio.ts", import.meta.url), "utf8");

test("the player bar has a volume slider wired to the player", () => {
  assert.match(bar, /<VolumeControl player=\{player\} \/>/);
  assert.match(songs, /aria-label="Volume"/);
  assert.match(songs, /player\.setVolume\(Number\(e\.target\.value\)\)/);
  assert.match(audio, /a\.volume = vol\.current;/);
  assert.match(audio, /localStorage\.setItem\(VOLUME_KEY/);
});

test("a back is remembered and a remembered song opens as Backed", () => {
  const done = songs.indexOf('setState("done");\n      rememberBacked(songId);');
  assert.ok(done > 0 || songs.includes('setState("done");\r\n      rememberBacked(songId);'), "a successful back is remembered");
  assert.match(songs, /readBacked\(raw\)\.includes\(songId\)\) setState\(\(s\) => \(s === "idle" \? "done" : s\)\)/);
  assert.match(songs, /BACKED_KEY = "sparkz:backed-songs"/);
});
