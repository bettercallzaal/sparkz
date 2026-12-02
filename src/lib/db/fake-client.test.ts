import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeClient } from "./fake-client";

test("fake Supabase client applies zero-based inclusive ranges after ordering", async () => {
  const rows = Array.from({ length: 501 }, (_, index) => ({ blocked_id: `fid:${String(index).padStart(3, "0")}` }));
  const { data, error } = await fakeClient({ user_blocks: rows })
    .from("user_blocks").select("blocked_id").order("blocked_id").range(500, 500);
  assert.equal(error, null);
  assert.deepEqual(data, [{ blocked_id: "fid:500" }]);
});
