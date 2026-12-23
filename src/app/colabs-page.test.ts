import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The /colabs page restates what the code already does. These checks keep it inside the
// positioning rules (CLAUDE.md) and the UI copy rules.
const PAGE = join(process.cwd(), "src", "app", "colabs", "page.tsx");
const src = readFileSync(PAGE, "utf8");

test("colabs page has the poidh section first, then Empire Builder", () => {
  const poidh = src.indexOf('id: "poidh"');
  const empire = src.indexOf('id: "empire-builder"');
  assert.ok(poidh > 0 && empire > poidh);
});

test("colabs page makes no raise, investment or percentage claims", () => {
  assert.doesNotMatch(src, /\braise\b|\braising\b|invest|profit|\d+\s*%/i);
  assert.doesNotMatch(src, /buy\s+respect|sell\s+respect|respect\s+for\s+sale/i);
});

test("colabs page has no em dashes", () => {
  assert.ok(!src.includes("—"));
});

test("every 'on Sparkz today' line names the file its claim comes from", () => {
  const block = (id: string) => src.slice(src.indexOf(`id: "${id}"`), src.indexOf("build: [", src.indexOf(`id: "${id}"`)));
  for (const id of ["poidh", "empire-builder", "songchainn"]) {
    const b = block(id);
    const lines = b.match(/^\s+"[^"]+",$/gm) ?? [];
    const sources = b.match(/\/\/ src\//g) ?? [];
    assert.ok(lines.length > 0, id);
    assert.equal(sources.length, lines.length, id);
  }
});

test("every resource link is https", () => {
  const hrefs = src.match(/href: "([^"]+)"/g) ?? [];
  assert.ok(hrefs.length >= 8);
  for (const h of hrefs) assert.match(h, /href: "https:\/\//);
});
