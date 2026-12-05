import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDirectory } from "./directory";
import type { Hearth } from "./supabase/types";

const row = (id: string, owner: number) =>
  ({ id, slug: id, name: id.toUpperCase(), type: "oss", status: "spark", bio: null, owner_fid: owner, metadata: {}, economic_config: {}, created_at: "2026-01-01T00:00:00Z" }) as unknown as Hearth;

test("buildDirectory counts backers and drops blocked owners", () => {
  const now = Date.parse("2026-12-05T00:00:00Z");
  const items = buildDirectory(
    [row("a", 1), row("b", 2)],
    [{ hearth_id: "a", kind: "boost", backer_id: "x@y.z", created_at: "2026-12-04T00:00:00Z" }],
    [],
    new Set(["fid:2"]),
    now,
  );
  assert.deepEqual(items.map((i) => i.id), ["a"]);
  assert.equal(items[0].backers, 1);
  assert.equal(items[0].boosts, 1);
  assert.equal(items[0].newThisWeek, 1);
});
