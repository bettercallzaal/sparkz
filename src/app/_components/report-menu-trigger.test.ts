import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// ORD-1710: the menu button on every Hearth page used to be the three typed characters
// "...", which read as stray dots under the title (WaveWarZ Africa and every other Hearth,
// even with an owner and a cover). It is now an icon with the same accessible name.
const src = readFileSync(new URL("./ReportMenu.tsx", import.meta.url), "utf8");
const start = src.indexOf("aria-label={`More options");
const end = src.indexOf("</button>", start);
const trigger = src.slice(start, end);

test("the menu button is found", () => {
  assert.ok(start > 0 && end > start);
});

test("the menu button holds an icon, not typed dots", () => {
  assert.ok(trigger.includes("<svg"));
  assert.ok(!/^\s*\.\.\.\s*$/m.test(trigger), "a bare ... line is back in the button");
});

test("the menu button keeps its accessible name and hides the icon from readers", () => {
  assert.ok(trigger.includes("aria-label={`More options for this ${thing}`}"));
  assert.ok(trigger.includes('aria-hidden="true"'));
});
