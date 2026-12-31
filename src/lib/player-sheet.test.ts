import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { closesSheet, playedPercent } from "./player-sheet";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");

test("a long drag closes the player, a short one springs back", () => {
  assert.equal(closesSheet(300, 900, 800), true);
  assert.equal(closesSheet(60, 900, 800), false);
});

test("a quick flick closes it, a shaky tap or a drag up does not", () => {
  assert.equal(closesSheet(80, 90, 800), true);
  assert.equal(closesSheet(10, 5, 800), false);
  assert.equal(closesSheet(-200, 90, 800), false);
  assert.equal(closesSheet(0, 0, 0), false);
});

test("the played line stays between 0 and 100, and is 0 until the length is known", () => {
  assert.equal(playedPercent(30, 120), 25);
  assert.equal(playedPercent(130, 120), 100);
  assert.equal(playedPercent(5, 0), 0);
  assert.equal(playedPercent(5, NaN), 0);
});

test("the full player keeps every control the old bar had", () => {
  const sheet = read("app", "_components", "SongSheet.tsx");
  for (const part of ["<BackButton", "<VolumeControl", "<SparkCount", "player.stop", "onPrevious", "onNext", "setShuffle", "setRepeatOne", "player.error"]) {
    assert.ok(sheet.includes(part), part);
  }
});

test("the native tab bar is hidden while the player is open, and put back", () => {
  const sheet = read("app", "_components", "SongSheet.tsx");
  assert.match(sheet, /hideNativeTabBar\(true\)/);
  assert.match(sheet, /return \(\) => \{[\s\S]*hideNativeTabBar\(false\)/);
  // Without animated the plugin takes the tab bar down, and the page with it.
  assert.match(read("lib", "native-tab-bar.ts"), /hidden, animated: true/);
});
