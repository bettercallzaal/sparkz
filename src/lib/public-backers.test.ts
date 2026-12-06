import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeClient } from "@/lib/db/fake-client";
import { loadPublicBackers } from "@/lib/public-backers";
import { setServiceClientForTests } from "@/lib/supabase/server";

test("public backers load settings in one batch, resolve each visible FID once and return safe labels", async (t) => {
  const db = fakeClient({ backer_visibility: [
    { backer_id: "fid:42", show_as_backer: true },
    { backer_id: "fid:44", show_as_backer: false },
  ] });
  let queries = 0;
  setServiceClientForTests({
    from(table: string) {
      queries++;
      assert.equal(table, "backer_visibility");
      return db.from(table);
    },
  });
  t.after(() => setServiceClientForTests(null));

  const fids: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    assert.equal(url.pathname, "/v1/userDataByFid");
    const fid = url.searchParams.get("fid")!;
    fids.push(fid);
    return Response.json({ messages: [{ data: {
      userDataBody: { type: "USER_DATA_TYPE_USERNAME", value: `user${fid}` },
    } }] });
  });

  function row(id: string, backer_id: string, created_at = "2026-12-07T00:00:00Z") {
    return {
      id, backer_id, created_at, kind: "boost" as const,
      metadata: { fc_username: "unverified" },
    };
  }

  const result = await loadPublicBackers([
    row("old-opt-in", "fid:42", "2026-11-01T00:00:00Z"),
    row("new-duplicate", "fid:42"),
    row("new-default", "fid:43"),
    row("opt-out", "fid:44"),
    row("blocked", "fid:45"),
    row("wallet", "0x1234"),
    row("legacy", "@legacy"),
  ], new Set(["fid:45"]));

  assert.equal(queries, 1);
  assert.deepEqual(fids.sort(), ["42", "43"]);
  assert.deepEqual(result, [
    { id: "old-opt-in", kind: "boost", label: "@user42" },
    { id: "new-duplicate", kind: "boost", label: "@user42" },
    { id: "new-default", kind: "boost", label: "@user43" },
    { id: "opt-out", kind: "boost", label: "a supporter" },
    { id: "wallet", kind: "boost", label: "a supporter" },
    { id: "legacy", kind: "boost", label: "@legacy" },
  ]);
});
