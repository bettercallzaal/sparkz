import { test } from "node:test";
import assert from "node:assert/strict";
import { isPublicReview, publicHearth } from "./sanitize";

test("no review flag or approved is public", () => {
  assert.equal(isPublicReview({}), true);
  assert.equal(isPublicReview(null), true);
  assert.equal(isPublicReview({ review: null }), true);
  assert.equal(isPublicReview({ review: "approved" }), true);
});

test("pending and rejected are not public", () => {
  assert.equal(isPublicReview({ review: "pending" }), false);
  assert.equal(isPublicReview({ review: "rejected" }), false);
});

test("an unexpected value is not public", () => {
  assert.equal(isPublicReview({ review: "maybe" }), false);
});

test("public Hearth output removes the owner's wallet and private metadata", () => {
  const hearth = publicHearth({
    id: "hearth-1",
    slug: "sparkz",
    owner_wallet: "0x1234567890123456789012345678901234567890",
    metadata: {
      owner_email: "private@example.com",
      ip_hash: "private-hash",
      farcaster: { username: "zaal" },
    },
  });

  assert.equal("owner_wallet" in hearth, false);
  assert.deepEqual(hearth.metadata, { farcaster: { username: "zaal" } });
});
