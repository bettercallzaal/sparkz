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

test("public Hearth output drops a column and a metadata key it does not name", () => {
  const row = {
    id: "hearth-1",
    slug: "sparkz",
    type: "oss",
    name: "Sparkz",
    bio: "Crediting contribution.",
    owner_wallet: "0x1234567890123456789012345678901234567890",
    owner_fid: 19640,
    status: "spark",
    economic_config: {},
    metadata: {
      review: "approved",
      image: "https://example.org/logo.png",
      stage: "building",
      future_private_key: "not for the public",
    },
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-02T00:00:00Z",
    future_column: "not for the public",
  };
  const hearth = publicHearth(row) as Record<string, unknown>;

  assert.equal("future_column" in hearth, false);
  assert.equal("owner_wallet" in hearth, false);
  assert.deepEqual(hearth.metadata, {
    review: "approved",
    image: "https://example.org/logo.png",
    stage: "building",
  });
  assert.doesNotMatch(JSON.stringify(hearth), /not for the public/);
  assert.deepEqual(Object.keys(hearth).sort(), [
    "bio",
    "created_at",
    "economic_config",
    "id",
    "metadata",
    "name",
    "owner_fid",
    "slug",
    "status",
    "type",
    "updated_at",
  ]);
});

test("public Hearth output keeps only the named fields a narrower row has", () => {
  const hearth = publicHearth({ slug: "sparkz", name: "Sparkz", metadata: null as unknown as Record<string, unknown> });
  assert.deepEqual(hearth, { slug: "sparkz", name: "Sparkz", metadata: {} });
});
