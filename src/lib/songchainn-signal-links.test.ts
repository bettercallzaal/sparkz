import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The signal must never link to a Hearth that is still in review: SONGCHAINN names a Hearth as
// soon as it asks for one, and a pending Hearth answers 404 to the public (13 Dec 2026: N3M3SIS,
// #1 in the top 10, linked to "This spark fizzled").
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("signal: songs and moments link to a Hearth only when it is open", () => {
  const src = read("../app/_components/SongchainnSignal.tsx");
  assert.match(src, /openHearths\.has\(slug\)/);
  assert.doesNotMatch(src, /`\/c\/\$\{s\.hearth_slug\}`/);
  assert.doesNotMatch(src, /`\/c\/\$\{m\.hearth_slug\}`/);
});

test("signal: both pages pass the open Hearths the Torch lit", () => {
  const torch = read("../app/t/[slug]/page.tsx");
  assert.match(torch, /<SongchainnSignal signal=\{signal\} openHearths=\{new Set\(litRaw\.map\(\(h\) => h\.slug\)\)\} \/>/);
  const hearth = read("../app/c/[slug]/page.tsx");
  assert.match(hearth, /loadLitHearths\(SONGCHAINN_PARTNER, unionSets\(blocked, blockedByOwners\)\)/);
  assert.match(hearth, /<SongchainnSignal signal=\{scSignal\} openHearths=\{scOpen\} \/>/);
});
