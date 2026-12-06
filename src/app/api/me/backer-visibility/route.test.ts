import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { mintSession, SESSION_COOKIE } from "@/lib/session";
import { fakeClient } from "@/lib/db/fake-client";
import { setServiceClientForTests } from "@/lib/supabase/server";

let writes: Record<string, unknown>[];
let reads: number;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = "test-only-session-secret-0123456789abcdef";
  writes = [];
  reads = 0;
  const db = fakeClient({ backer_visibility: writes });
  setServiceClientForTests({
    from(table: string) {
      assert.equal(table, "backer_visibility");
      reads++;
      return Object.assign(db.from(table), {
        upsert(row: Record<string, unknown>, options: { onConflict: string }) {
          assert.equal(options.onConflict, "backer_id");
          const existing = writes.findIndex((entry) => entry.backer_id === row.backer_id);
          if (existing < 0) writes.push(row);
          else writes[existing] = row;
          return { error: null };
        },
      });
    },
  });
});

afterEach(() => {
  setServiceClientForTests(null);
  delete process.env.SPARKZ_SESSION_SECRET;
});

function request(method: "GET" | "POST", fid?: number, body?: unknown) {
  const headers = new Headers({ origin: "https://trysparkz.com", "content-type": "application/json" });
  if (fid) headers.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest("https://trysparkz.com/api/me/backer-visibility", {
    method, headers, body: JSON.stringify(body),
  });
}

test("backer visibility GET and POST require a session before database access", async () => {
  const { GET, POST } = await import("./route");
  assert.equal((await GET(request("GET"))).status, 401);
  assert.equal((await POST(request("POST", undefined, { show_as_backer: true, backer_id: "fid:42" }))).status, 401);
  assert.equal(reads, 0);
});

test("backer visibility reads and upserts only the session identity, ignoring a body id", async () => {
  const { GET, POST } = await import("./route");
  const unset = await GET(request("GET", 42));
  assert.match(unset.headers.get("cache-control") ?? "", /private, no-store/);
  assert.deepEqual((await unset.json()).data, { show_as_backer: null });

  for (const choice of [true, false]) {
    const result = await POST(request("POST", 42, { show_as_backer: choice, backer_id: "fid:123" }));
    assert.equal(result.status, 200);
    assert.deepEqual(writes.map(({ backer_id, show_as_backer }) => ({ backer_id, show_as_backer })), [
      { backer_id: "fid:42", show_as_backer: choice },
    ]);
    assert.deepEqual((await (await GET(request("GET", 42))).json()).data, { show_as_backer: choice });
  }
  assert.deepEqual((await (await GET(request("GET", 123))).json()).data, { show_as_backer: null });
});

test("backer visibility rejects an invalid setting", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(request("POST", 42, { show_as_backer: "false" }))).status, 400);
  assert.equal(reads, 0);
});
