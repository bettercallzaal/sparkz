import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHearthMetadata } from "./hearth-metadata";

const ORIGIN = "https://sparkz.test";
const BARE = { title: "Hearth" };
const h = (metadata: unknown) => ({ name: "Secret Name", bio: "Secret bio", metadata });
const embed = (m: ReturnType<typeof buildHearthMetadata>) => String((m.other as Record<string, unknown>)["fc:miniapp"]);

test("no Hearth, or a Hearth the page gate hides (signed-out viewer an owner blocked), gets the bare title", () => {
  assert.deepEqual(buildHearthMetadata(null, true, "h", null, ORIGIN), BARE);
  assert.deepEqual(buildHearthMetadata(h({}), false, "h", null, ORIGIN), BARE);
});

test("pending and rejected Hearths get the bare title for every viewer, owner and admin included", () => {
  for (const review of ["pending", "rejected"]) {
    assert.deepEqual(buildHearthMetadata(h({ review }), true, "h", null, ORIGIN), BARE, review);
    assert.deepEqual(buildHearthMetadata(h({ review }), true, "h", 0, ORIGIN), BARE, review);
  }
});

test("an approved public Hearth gets full metadata", () => {
  for (const meta of [{ review: "approved" }, {}]) {
    const m = buildHearthMetadata(h(meta), true, "h", null, ORIGIN);
    assert.equal(m.title, "Secret Name");
    assert.equal(m.description, "Secret bio");
    assert.ok(embed(m).includes(`${ORIGIN}/c/h`));
  }
});

test("slugs are encoded in og image and launch url; dot slugs get no metadata", () => {
  const e = embed(buildHearthMetadata(h({}), true, "a b/c", null, ORIGIN));
  assert.ok(e.includes("/c/a%20b%2Fc"));
  assert.ok(e.includes("slug=a%20b%2Fc"));
  assert.deepEqual(buildHearthMetadata(h({}), true, "..", null, ORIGIN), BARE);
  assert.deepEqual(buildHearthMetadata(h({}), true, ".", null, ORIGIN), BARE);
});
