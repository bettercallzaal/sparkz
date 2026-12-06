import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { llmsTxt } from "./features";
import { ZAO_HEARTHS } from "./zao-seed";

// The pitch (ORD-1710): one line, word for word, plus the tagline.
const ONE_LINER = "Where The ZAO's projects live, and where everyone who helps, person or agent, gets fair credit.";
const TAGLINE = "Start with a spark, not a token";
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the sparkz seed Hearth carries the one-liner as its bio", () => {
  assert.equal(ZAO_HEARTHS.find((h) => h.slug === "sparkz")?.bio, ONE_LINER);
});

test("the seed script keeps the same sparkz bio", () => {
  assert.ok(read("scripts/seed-zao-projects.mjs").includes(`bio: "${ONE_LINER}"`));
});

test("README leads with the one-liner and the tagline", () => {
  const readme = read("README.md");
  assert.ok(readme.includes(ONE_LINER));
  assert.ok(readme.includes(`<strong>${TAGLINE}.</strong>`));
});

test("llms.txt summary has the one-liner (after \"Sparkz is\") and the tagline", () => {
  const txt = llmsTxt();
  assert.ok(txt.includes(`Sparkz is w${ONE_LINER.slice(1)}`));
  assert.ok(txt.includes(`${TAGLINE}.`));
});

test("the app store promo draft has the pitch, options within 170 characters, and no em dash", () => {
  const doc = read("docs/APP-STORE-PROMO-TEXT.md").split(String.fromCharCode(13)).join("");
  assert.ok(doc.includes(ONE_LINER) && doc.includes(TAGLINE));
  const options = [...doc.matchAll(/## Option \d+ \((\d+) characters\)\n\n(.+)\n/g)];
  assert.ok(options.length >= 3);
  for (const [, n, text] of options) {
    assert.equal(text.length, Number(n));
    assert.ok(text.length <= 170);
  }
  assert.ok(!doc.includes("\u2014"));
});
