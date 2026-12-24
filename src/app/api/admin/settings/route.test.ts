import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { mintAddressSession, mintSession, SESSION_COOKIE } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";

const KEY = "test-only-session-secret-0123456789abcdef";
let reads = 0;
const client = { from() { reads++; throw new Error("database should not be reached"); } };

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  reads = 0;
  setServiceClientForTests(client);
});
afterEach(() => {
  setServiceClientForTests(null);
  delete process.env.SPARKZ_SESSION_SECRET;
});

function request(fid?: number) {
  const headers = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin", "content-type": "application/json" });
  if (fid) headers.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest("https://trysparkz.com/api/admin/settings", { method: "GET", headers });
}

test("settings read rejects a missing session before database access", async () => {
  const { GET } = await import("./route");
  assert.equal((await GET(request())).status, 401);
  assert.equal(reads, 0);
});

test("settings read rejects a signed-in non-Zaal admin before database access", async () => {
  const { GET } = await import("./route");
  assert.equal((await GET(request(1057869))).status, 403);
  assert.equal(reads, 0);
});

test("settings read rejects an admin wallet that is not zaal.eth before database access", async () => {
  const { GET } = await import("./route");
  const headers = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  headers.set("cookie", `${SESSION_COOKIE}=${mintAddressSession("0xf73485a61856ab07ad57152151db3ab99df9a8ea")}`);
  const res = await GET(new NextRequest("https://trysparkz.com/api/admin/settings", { method: "GET", headers }));
  assert.equal(res.status, 403);
  assert.equal(reads, 0);
});

test("settings write answers malformed JSON with a 400, before database access", async () => {
  const { POST } = await import("./route");
  const headers = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin", "content-type": "application/json" });
  headers.set("cookie", `${SESSION_COOKIE}=${mintSession(19640)}`);
  const res = await POST(new NextRequest("https://trysparkz.com/api/admin/settings", { method: "POST", headers, body: "{not json" }));
  assert.equal(res.status, 400);
  assert.equal(reads, 0);
});
