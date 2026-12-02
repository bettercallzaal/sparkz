import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

const ME = 1234;
const OTHER = 5678;
let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = "test-only-session-secret-0123456789abcdef";
  tables = { follows: [], user_blocks: [] };
  setServiceClientForTests(fakeClient(tables));
});

function req(fid?: number, method = "GET", body?: unknown) {
  const headers = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (fid) headers.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest("https://trysparkz.com/api/follows", {
    method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test("401 happens before reading follows", async () => {
  const { GET } = await import("./route");
  const response = await GET(req());
  assert.equal(response.status, 401);
  assert.deepEqual(tables.follows, []);
});

test("self-follow is refused", async () => {
  const { POST } = await import("./route");
  const response = await POST(req(ME, "POST", { fid: ME }));
  assert.equal(response.status, 400);
  assert.deepEqual(tables.follows, []);
});

test("duplicate follows are idempotent and mutual follows are reported", async () => {
  const { POST } = await import("./route");
  let response = await POST(req(ME, "POST", { fid: OTHER }));
  assert.equal(response.status, 201);
  response = await POST(req(ME, "POST", { fid: OTHER }));
  assert.equal(response.status, 200);
  tables.follows.push({ follower_id: `fid:${OTHER}`, followee_id: `fid:${ME}` });
  response = await POST(req(OTHER, "POST", { fid: ME }));
  assert.equal(response.status, 200);
});

test("follow list reports both unmatched directions and mutual friends without wallet ids", async () => {
  tables.follows.push(
    { follower_id: `fid:${ME}`, followee_id: `fid:${OTHER}` },
    { follower_id: `fid:${OTHER}`, followee_id: `fid:${ME}` },
    { follower_id: `fid:${ME}`, followee_id: "0x1234567890123456789012345678901234567890" },
    { follower_id: "0x1234567890123456789012345678901234567890", followee_id: `fid:${ME}` },
  );
  const { GET } = await import("./route");
  const response = await GET(req(ME));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.data.friends, [OTHER]);
  assert.deepEqual(body.data.following, [OTHER]);
  assert.deepEqual(body.data.followers, [OTHER]);
  assert.equal(JSON.stringify(body).includes("0x1234567890123456789012345678901234567890"), false);
});
