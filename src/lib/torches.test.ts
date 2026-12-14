import { test } from "node:test";
import assert from "node:assert/strict";
import { isTorch, litBySlug, torchPartnerId } from "./torches";

test("SONGCHAINN's own Hearth is a Torch without a mark", () => {
  assert.equal(isTorch({ slug: "songchainn", metadata: {} }), true);
});

test("a Hearth marked kind torch is a Torch; any other Hearth is not", () => {
  assert.equal(isTorch({ slug: "app", metadata: { kind: "torch" } }), true);
  assert.equal(isTorch({ slug: "artist", metadata: { partner: "songchainn" } }), false);
  assert.equal(isTorch({ slug: "x", metadata: null }), false);
});

test("SONGCHAINN's partner id is songchainn; another Torch's is its slug", () => {
  assert.equal(torchPartnerId({ slug: "songchainn" }), "songchainn");
  assert.equal(torchPartnerId({ slug: "other-app" }), "other-app");
});

test("a Hearth SONGCHAINN opened is lit by the songchainn Torch", () => {
  assert.equal(litBySlug({ partner: "songchainn" }), "songchainn");
  assert.equal(litBySlug({ partner: "other-app" }), "other-app");
});

test("no partner, or a malformed one, means not lit by any Torch", () => {
  for (const m of [null, {}, { partner: 3 }, { partner: "../admin" }, { partner: "Bad Slug" }, { partner: "" }]) {
    assert.equal(litBySlug(m), null, JSON.stringify(m));
  }
});
