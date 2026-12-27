import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { repoLink } from "./repo-link.ts";

test("an open source Hearth with no repo saved has no repo link", () => {
  for (const meta of [null, undefined, {}, { repo_owner: "a", repo_name: "b" }, { repo_url: "" }, { repo_url: null }]) assert.deepEqual(repoLink(meta), []);
});
test("a saved repo shows as owner/name, and never as undefined", () => {
  assert.deepEqual(repoLink({ repo_owner: "ZAODEVZ", repo_name: "zao-brain", repo_url: "https://github.com/ZAODEVZ/zao-brain" }), [{ label: "ZAODEVZ/zao-brain", href: "https://github.com/ZAODEVZ/zao-brain" }]);
  assert.equal(repoLink({ repo_url: "https://github.com/ZAODEVZ/zao-brain" })[0].label, "GitHub");
  assert.deepEqual(repoLink({ repo_owner: "a", repo_name: "b", repo_url: "javascript:alert(1)" }), []);
});
test("the Hearth page takes its repo link from here", () => {
  const page = readFileSync(new URL("../app/c/[slug]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /\.\.\.\(oss \? repoLink\(oss\) : \[\]\)/);
  assert.doesNotMatch(page, /href: oss\.repo_url/);
});
