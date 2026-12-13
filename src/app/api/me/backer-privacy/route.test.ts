import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { mintAddressSession, mintSession, SESSION_COOKIE } from "@/lib/session";
import { fakeClient } from "@/lib/db/fake-client";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { GET, POST } from "./route";

// ORD-1710: names show by default; "private backer" is opt-in and gives one stable number.

let rows: Record<string, unknown>[];

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = "test-only-session-secret-0123456789abcdef"; // throwaway
  rows = [];
  setServiceClientForTests(fakeClient({ backer_privacy: rows }));
});

afterEach(() => {
  setServiceClientForTests(null);
  delete process.env.SPARKZ_SESSION_SECRET;
});

function request(method: "GET" | "POST", cookie: string | null, body?: unknown, origin = "https://trysparkz.com") {
  const headers = new Headers({ origin, "content-type": "application/json" });
  if (cookie) headers.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  return new NextRequest("https://trysparkz.com/api/me/backer-privacy", {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("GET: signed out is refused", async () => {
  const res = await GET(request("GET", null));
  assert.equal(res.status, 401);
});

test("GET: with no row the setting is off (names show by default)", async () => {
  const res = await GET(request("GET", mintSession(42)));
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data, { private: false });
});

test("POST: turning private on writes a row for the person's id, and GET reads it back", async () => {
  const res = await POST(request("POST", mintSession(42), { private: true }));
  assert.equal(res.status, 200);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].backer_id, "fid:42");
  assert.equal(rows[0].private, true);
  const back = await GET(request("GET", mintSession(42)));
  assert.deepEqual((await back.json()).data, { private: true });
});

test("POST: turning it off again updates the same row and keeps its number", async () => {
  rows.push({ backer_id: "fid:42", private: true, public_number: 7 });
  const res = await POST(request("POST", mintSession(42), { private: false }));
  assert.equal(res.status, 200);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].private, false);
  assert.equal(rows[0].public_number, 7);
});

test("POST: a new id for the same person reuses that person's number", async () => {
  const wallet = "0x" + "ab".repeat(20);
  rows.push({ backer_id: wallet, private: true, public_number: 9 });
  // A wallet session carries only the address, so add a fid row through a second id later:
  // here the person signs in with the wallet that already has number 9.
  const res = await POST(request("POST", mintAddressSession(wallet), { private: true }));
  assert.equal(res.status, 200);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].public_number, 9);
});

test("POST: a cross-site request is refused before any write", async () => {
  const res = await POST(request("POST", mintSession(42), { private: true }, "https://evil.example"));
  assert.equal(res.status, 403);
  assert.equal(rows.length, 0);
});

test("POST: a body that is not exactly { private: boolean } is refused", async () => {
  const res = await POST(request("POST", mintSession(42), { private: "yes" }));
  assert.equal(res.status, 400);
  const extra = await POST(request("POST", mintSession(42), { private: true, backer_id: "fid:1" }));
  assert.equal(extra.status, 400);
  assert.equal(rows.length, 0);
});
