import { test } from "node:test";
import assert from "node:assert/strict";
import { capOgText, OG_TITLE_MAX } from "./og-text";

test("short text passes through, whitespace collapsed", () => {
  assert.equal(capOgText("  Sparkz \n card ", OG_TITLE_MAX), "Sparkz card");
});

test("long text is cut to the cap, ending in dots", () => {
  const out = capOgText("a".repeat(5000), OG_TITLE_MAX);
  assert.ok(Array.from(out).length <= OG_TITLE_MAX + 2);
  assert.ok(out.endsWith("..."));
});

test("does not split a multi-byte character", () => {
  const out = capOgText("\u{1F525}".repeat(200), 10);
  assert.ok(!out.includes("\uFFFD"));
});
