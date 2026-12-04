import { test } from "node:test";
import assert from "node:assert/strict";
import { loadPublicHearths, loadPublicHearthsResult } from "./public-hearths";

const quiet = <T>(fn: () => Promise<T>): Promise<T> => {
  const original = console.error;
  console.error = () => {};
  return fn().finally(() => {
    console.error = original;
  });
};

test("an empty read is ok with no Hearths", async () => {
  const res = await loadPublicHearthsResult(async () => ({ data: [], error: null }));
  assert.deepEqual(res, { status: "ok", hearths: [] });
});

test("a query error is unavailable, not empty", async () => {
  const res = await quiet(() => loadPublicHearthsResult(async () => ({ data: null, error: { message: "down" } })));
  assert.deepEqual(res, { status: "unavailable", hearths: [] });
});

test("a thrown read is unavailable, not empty", async () => {
  const res = await quiet(() =>
    loadPublicHearthsResult(async () => {
      throw new Error("no database");
    }),
  );
  assert.deepEqual(res, { status: "unavailable", hearths: [] });
});

test("rows come back through the public field list", async () => {
  const res = await loadPublicHearthsResult(async () => ({
    data: [
      {
        id: "1",
        slug: "sparkz",
        name: "Sparkz",
        owner_wallet: "0x1234567890123456789012345678901234567890",
        metadata: { review: "approved", owner_email: "a@example.com", other: "x" },
        extra_column: "x",
      },
    ],
    error: null,
  }));
  assert.equal(res.status, "ok");
  assert.deepEqual(res.hearths, [{ id: "1", slug: "sparkz", name: "Sparkz", metadata: { review: "approved" } }]);
});

test("the list wrapper is empty when the read is unavailable", async () => {
  const list = await quiet(() => loadPublicHearths(undefined, async () => ({ data: null, error: { message: "down" } })));
  assert.deepEqual(list, []);
});
