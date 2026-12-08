import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify } from "./slug";
import { timeAgo } from "./time-ago";

test("slugify: same rule as the six copies it replaced", () => {
  assert.equal(slugify("COC Concertz!"), "coc-concertz");
  assert.equal(slugify("  --WaveWarZ   Africa--  "), "wavewarz-africa");
  assert.equal(slugify("a".repeat(70)).length, 48);
  assert.equal(slugify("a".repeat(70), { max: 64 }).length, 64);
});

test("slugify: fallback when nothing is left", () => {
  assert.equal(slugify("!!!"), "");
  assert.equal(slugify("!!!", { fallback: "repo" }), "repo");
});

test("slugify: a cut never leaves a trailing dash", () => {
  const s = slugify(`${"a".repeat(47)} b`);
  assert.equal(s, "a".repeat(47));
});

test("timeAgo", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  assert.equal(timeAgo("2026-12-07T11:59:30Z", now), "just now");
  assert.equal(timeAgo("2026-12-07T11:55:00Z", now), "5m ago");
  assert.equal(timeAgo("2026-12-07T09:00:00Z", now), "3h ago");
  assert.equal(timeAgo("2026-12-05T12:00:00Z", now), "2d ago");
  assert.equal(timeAgo("2026-12-08T12:00:00Z", now), "just now");
});
