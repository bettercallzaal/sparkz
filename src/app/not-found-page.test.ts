import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// A missing path returns 404 but used to carry the home page title and description,
// because not-found.tsx exported no metadata of its own.
const src = readFileSync(join(process.cwd(), "src", "app", "not-found.tsx"), "utf8");

test("not-found page sets its own title and description", () => {
  assert.match(src, /export const metadata/);
  assert.match(src, /title:\s*"Page not found"/);
  assert.match(src, /description:\s*"/);
});

test("not-found page has no em dashes", () => {
  assert.ok(!src.includes("—"));
});
