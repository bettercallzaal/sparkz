import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Public Hearth pages do not promote token launches or show token-specific panels.
const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const PAGE = ["app", "c", "[slug]", "page.tsx"];

test("public Hearth pages omit token-specific panels", () => {
  const src = read(...PAGE);
  assert.doesNotMatch(src, /TokenSparkPanel|readTokenSpark|EmpireLeaderboard/);
});

test("demo copy contains no token-launch promotion", () => {
  const demo = read("app", "demo", "page.tsx");
  assert.doesNotMatch(demo, /coin|token|Clanker|launchpad/i);
});
