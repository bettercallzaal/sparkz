import { test } from "node:test";
import assert from "node:assert/strict";
import { capOgText, OG_SUBTITLE_MAX, OG_TITLE_MAX } from "./og-text";

test("short text passes through, whitespace collapsed", () => {
  assert.equal(capOgText("  Sparkz \n card ", OG_TITLE_MAX), "Sparkz card");
});

test("long text is cut to the cap, dots included, ending in dots", () => {
  for (const max of [OG_TITLE_MAX, OG_SUBTITLE_MAX]) {
    const out = capOgText("a".repeat(5000), max);
    assert.equal(Array.from(out).length, max);
    assert.ok(out.endsWith("..."));
  }
});

test("text exactly at the cap is kept whole; one over is cut to the cap", () => {
  assert.equal(capOgText("b".repeat(OG_TITLE_MAX), OG_TITLE_MAX), "b".repeat(OG_TITLE_MAX));
  assert.equal(Array.from(capOgText("b".repeat(OG_TITLE_MAX + 1), OG_TITLE_MAX)).length, OG_TITLE_MAX);
});

test("does not split a multi-byte character", () => {
  const out = capOgText("\u{1F525}".repeat(200), 10);
  assert.ok(!out.includes("\uFFFD"));
});
