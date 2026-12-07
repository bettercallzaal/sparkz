import { test } from "node:test";
import assert from "node:assert/strict";
import { hearthSlugForRepo } from "./repo-map.mjs";

test("configured repository resolves case-insensitively", () => {
  assert.equal(hearthSlugForRepo("bettercallzaal/sparkz"), "sparkz");
  assert.equal(hearthSlugForRepo("BetterCallZaal/Sparkz"), "sparkz");
});

test("unconfigured, malformed, and duplicated entries resolve to null", () => {
  assert.equal(hearthSlugForRepo("org/repo"), null);
  assert.equal(hearthSlugForRepo("sparkz"), null);
  const duplicated = [
    { repo: "org/repo", hearthSlug: "one" },
    { repo: "Org/Repo", hearthSlug: "two" },
  ];
  assert.equal(hearthSlugForRepo("org/repo", duplicated), null);
});
