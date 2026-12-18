import { test } from "node:test";
import assert from "node:assert/strict";
import { buildChecklist, checklistRow, filterChecklist } from "./hearth-checklist";

const h = (slug: string, economic_config: Record<string, unknown> = {}, metadata: Record<string, unknown> = {}) => ({
  slug,
  name: slug.toUpperCase(),
  economic_config,
  metadata,
});

test("a bare Hearth is an idea with every item blank", () => {
  const r = checklistRow(h("bare"));
  assert.deepEqual(r.checks, {});
  assert.equal(r.idea, true);
  assert.equal(r.tokenless, false);
  assert.equal(r.note, "Idea, no Empire yet. Nothing linked yet.");
});

test("each check carries the link that proves it", () => {
  const r = checklistRow(
    h(
      "zabal",
      { empire_id: "sparkz6071a1", empire_address: "0xabc" },
      { links: { website: "https://zabal.art", github: "https://github.com/bettercallzaal/zabal" } },
    ),
  );
  assert.equal(r.checks.website, "https://zabal.art/");
  assert.equal(r.checks.github, "https://github.com/bettercallzaal/zabal");
  assert.equal(r.checks.empire, "https://www.empirebuilder.world/empire/sparkz6071a1");
  assert.equal(r.checks.treasury, "https://www.empirebuilder.world/empire/sparkz6071a1");
  assert.equal(r.checks.token, undefined);
  assert.equal(r.tokenless, true);
  assert.equal(r.idea, false);
  assert.equal(r.note, "Tokenless Empire. Has Website, GitHub, Empire, Treasury.");
});

test("unsafe or wrong links stay blank, never guessed", () => {
  const r = checklistRow(
    h("x", {}, { links: { website: "http://plain.example", github: "https://gitlab.com/a/b" }, repo_url: "javascript:alert(1)" }),
  );
  assert.deepEqual(r.checks, {});
});

test("an OSS Hearth's repo counts as GitHub; a token alone is not an Empire", () => {
  const r = checklistRow(h("oss", { token_address: "0xdef" }, { repo_url: "https://github.com/a/b" }));
  assert.equal(r.checks.github, "https://github.com/a/b");
  assert.equal(r.checks.token, "/c/oss");
  assert.equal(r.checks.empire, undefined);
  assert.equal(r.idea, true);
});

test("the leaderboard check follows the Hearths that show one", () => {
  assert.equal(checklistRow(h("zao-fractal")).checks.leaderboard, "/c/zao-fractal");
  assert.equal(checklistRow(h("zoostr")).checks.leaderboard, "/c/zoostr");
  assert.equal(checklistRow(h("other")).checks.leaderboard, undefined);
});

test("the hat check links only where a hat answers", () => {
  // sparkz has a live claim link at /c/sparkz/hat (hat-claim.ts), even with no hat in metadata.
  assert.equal(checklistRow(h("sparkz")).checks.hat, "/c/sparkz/hat");
  // Any other slug 404s at /hat, so a metadata hat links to the Hearth page that shows it.
  assert.equal(checklistRow(h("other", {}, { hat: "226.1" })).checks.hat, "/c/other");
  assert.equal(checklistRow(h("other")).checks.hat, undefined);
});

test("rows sort by name and filters keep has or missing", () => {
  const rows = buildChecklist([h("b", { empire_id: "1" }), h("a"), h("c", {}, { links: { website: "https://c.example" } })]);
  assert.deepEqual(rows.map((r) => r.slug), ["a", "b", "c"]);
  assert.deepEqual(filterChecklist(rows, { empire: "has" }).map((r) => r.slug), ["b"]);
  assert.deepEqual(filterChecklist(rows, { empire: "missing", website: "has" }).map((r) => r.slug), ["c"]);
  assert.deepEqual(filterChecklist(rows, {}).length, 3);
});
