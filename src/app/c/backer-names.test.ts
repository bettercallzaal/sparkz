import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("public Backers tab renders the resolved backer label", () => {
  const page = readFileSync(new URL("./[slug]/page.tsx", import.meta.url), "utf8");
  const tab = page.slice(page.indexOf('id: "backers"'));
  assert.match(page, /const publicBackers = await loadPublicBackers\(/);
  assert.match(tab, /publicBackers\.map\(/);
  assert.match(tab, /\{b\.label\}/);
  assert.doesNotMatch(tab, /maskBacker\(/);
});
