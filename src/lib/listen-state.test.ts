import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LIST_FAILED_TEXT, NO_SONGS_TEXT, whyNoSongs } from "./listen-state";

// Listen is a tab in the iPhone app (ORD-2570). With no songs to show, the page says why
// in plain words; it never falls back to the Hearth list without a word.

test("no songs: a feed that could not be read is failed, a read feed with none is empty", () => {
  assert.equal(whyNoSongs(null), "failed");
  assert.equal(whyNoSongs([]), "empty");
  assert.equal(whyNoSongs([{ name: "x" }]), null);
});

test("the words are plain, differ for failed and empty, and name no cause they cannot know", () => {
  assert.equal(NO_SONGS_TEXT.failed, "The songs did not load. Try again in a minute.");
  assert.equal(NO_SONGS_TEXT.empty, "No songs to play here yet.");
  assert.notEqual(NO_SONGS_TEXT.failed, NO_SONGS_TEXT.empty);
  assert.equal(LIST_FAILED_TEXT, "The list did not load. Try again in a minute.");
  for (const text of [NO_SONGS_TEXT.failed, NO_SONGS_TEXT.empty, LIST_FAILED_TEXT]) {
    assert.doesNotMatch(text, /error|500|undefined|null|feed|server/i, text);
    assert.doesNotMatch(text, /[\u2013\u2014]/, "no long dash");
  }
});

test("the Listen page hands the reason to the list, and the list says it", () => {
  const dir = join(process.cwd(), "src", "app", "explore");
  const page = readFileSync(join(dir, "page.tsx"), "utf8");
  assert.match(page, /loadListenOrWhy\(hidden\)/);
  assert.match(page, /noSongs=\{data\} listFailed=\{listFailed\}/);
  // A failed Hearth list is marked failed, not left to read as "none yet".
  assert.match(page, /catch \(err\) \{\s*console\.error\("\[sparkz:explore\]", err\);\s*listFailed = true;/);
  const client = readFileSync(join(dir, "ExploreClient.tsx"), "utf8");
  assert.match(client, /<p role="status" data-no-songs=\{noSongs\}[^>]*>\s*\{NO_SONGS_TEXT\[noSongs\]\}/);
  assert.match(client, /\{listFailed \? \(\s*<span role="status" data-list-failed>\{LIST_FAILED_TEXT\}<\/span>/);
  // Red control: the failed line is checked before "Music coming soon" and "No Hearths yet."
  assert.ok(client.indexOf("data-list-failed") < client.indexOf("Music coming soon"));
  const lib = readFileSync(join(process.cwd(), "src", "lib", "listen.ts"), "utf8");
  assert.match(lib, /const why = whyNoSongs\(artists\);/);
  // /api/listen still gets null when there are no songs, as before.
  assert.match(lib, /return typeof listen === "string" \? null : listen;/);
});
