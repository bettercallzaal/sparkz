import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The /help page restates copy the app already shows. These checks keep it inside the
// positioning rules (CLAUDE.md): no raise or investment language, no percentages, and
// Respect is never offered for sale.
const PAGE = join(process.cwd(), "src", "app", "help", "page.tsx");
const src = readFileSync(PAGE, "utf8");

test("help page links search, explore and support", () => {
  assert.match(src, /href="\/search"/);
  assert.match(src, /href="\/explore"/);
  assert.match(src, /href="\/support"/);
});

test("help page makes no raise, investment or percentage claims", () => {
  assert.doesNotMatch(src, /\braise\b|\braising\b|invest|profit|\d+\s*%/i);
  assert.doesNotMatch(src, /buy\s+respect|sell\s+respect|respect\s+for\s+sale/i);
});

test("help page has no em dashes", () => {
  assert.ok(!src.includes("\u2014"));
});

test("every answer names the file its copy comes from", () => {
  const answers = src.match(/\bq: "/g) ?? [];
  const sources = src.match(/\/\/ src\/app\//g) ?? [];
  assert.ok(answers.length > 0);
  assert.equal(sources.length, answers.length);
});
