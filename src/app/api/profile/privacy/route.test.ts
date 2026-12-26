import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintAddressSession } from "@/lib/session";
import { resetMemoryLimits } from "@/lib/memory-limit";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

// Wallet sessions only, and the nickname lookup is stubbed, so no Farcaster read leaves the test.
globalThis.fetch = (async (input: string | URL | Request) =>
  String(input instanceof Request ? input.url : input).includes("userNameProofByName")
    ? new Response('{"error_detail":"status: NotFound"}', { status: 400 })
    : new Response("{}", { status: 200 })) as typeof fetch;
const ME = "0x1111111111111111111111111111111111111111";
const OTHER = "0x2222222222222222222222222222222222222222";
let tables: FakeTables;

beforeEach(() => {
  resetMemoryLimits();
  process.env.SPARKZ_SESSION_SECRET = "test-only-session-secret-0123456789abcdef";
  tables = { profiles: [], wallet_visibility: [], account_identities: [] };
  setServiceClientForTests(fakeClient(tables));
});

function req(address?: string, method = "GET", body?: unknown) {
  const headers = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (address) headers.set("cookie", `${SESSION_COOKIE}=${mintAddressSession(address)}`);
  return new NextRequest("https://trysparkz.com/api/profile/privacy", {
    method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test("401 before any read or write", async () => {
  const { GET, PUT } = await import("./route");
  assert.equal((await GET(req())).status, 401);
  assert.equal((await PUT(req(undefined, "PUT", { visibility: "public" }))).status, 401);
  assert.deepEqual(tables.profiles, []);
});

test("a new person reads as a Public profile with every wallet Private", async () => {
  const { GET } = await import("./route");
  const body = await (await GET(req(ME))).json();
  assert.deepEqual(body.data, { nickname: null, visibility: "public", wallets: [{ address: ME, visibility: "private" }] });
});

test("saving a nickname and levels writes only the caller's row", async () => {
  const { PUT } = await import("./route");
  const res = await PUT(req(ME, "PUT", { nickname: " Zed ", visibility: "friends", wallets: [{ address: ME.toUpperCase().replace("0X", "0x"), visibility: "public" }] }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.data, { nickname: "Zed", visibility: "friends", wallets: [{ address: ME, visibility: "public" }] });
  assert.equal(tables.profiles.length, 1);
  assert.equal(tables.profiles[0].person_id, ME);
});

test("a wallet that is not the caller's is refused and nothing is saved", async () => {
  const { PUT } = await import("./route");
  const res = await PUT(req(ME, "PUT", { visibility: "public", wallets: [{ address: OTHER, visibility: "public" }] }));
  assert.equal(res.status, 400);
  assert.deepEqual(tables.profiles, []);
  assert.deepEqual(tables.wallet_visibility, []);
});

test("a nickname taken by someone else, in any case, is refused", async () => {
  const { PUT } = await import("./route");
  assert.equal((await PUT(req(OTHER, "PUT", { nickname: "John Smith 0" }))).status, 200);
  for (const nickname of ["john smith 0", "JohnSmith0", "John  Smith.O", "J0hn 5mith o", "John-SmIth_0"]) {
    assert.equal((await PUT(req(ME, "PUT", { nickname }))).status, 409, nickname);
  }
  assert.deepEqual(tables.profiles.map((r) => [r.person_id, r.nickname, r.nickname_key]), [[OTHER, "John Smith 0", "johnsmltho"]]);
});

test("unknown fields and bad levels are refused", async () => {
  const { PUT } = await import("./route");
  assert.equal((await PUT(req(ME, "PUT", { visibility: "everyone" }))).status, 400);
  assert.equal((await PUT(req(ME, "PUT", { person_id: OTHER }))).status, 400);
  assert.equal((await PUT(req(ME, "PUT", { nickname: "0xdead" }))).status, 400);
});

test("a cross-site write is refused", async () => {
  const { PUT } = await import("./route");
  const r = new NextRequest("https://trysparkz.com/api/profile/privacy", {
    method: "PUT",
    headers: { origin: "https://evil.example", cookie: `${SESSION_COOKIE}=${mintAddressSession(ME)}` },
    body: JSON.stringify({ visibility: "public" }),
  });
  assert.equal((await PUT(r)).status, 403);
});
