import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { mintSession, SESSION_COOKIE } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const W = "0xF73485A61856AB07AD57152151DB3AB99DF9A8EA";
let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = { hearths: [] };
  setServiceClientForTests(fakeClient(tables));
});
afterEach(() => {
  setServiceClientForTests(null);
  delete process.env.SPARKZ_SESSION_SECRET;
});

function post(body: unknown, fid?: number) {
  const headers = new Headers({ "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (fid) headers.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest("https://trysparkz.com/api/admin/owner-wallet", { method: "POST", headers, body: JSON.stringify(body) });
}

test("not an admin: refused, nothing written", async () => {
  tables.hearths.push({ id: "s", slug: "songchainn", owner_wallet: null });
  const { POST } = await import("./route");
  assert.equal((await POST(post({ slug: "songchainn", wallet: W }))).status, 401);
  assert.ok([401, 403].includes((await POST(post({ slug: "songchainn", wallet: W }, 12345))).status));
  assert.equal(tables.hearths[0].owner_wallet, null);
});

test("an admin gives an ownerless Hearth a wallet owner, lowercased, owner_fid untouched", async () => {
  tables.hearths.push({ id: "s", slug: "songchainn", owner_wallet: null, owner_fid: null });
  const { POST } = await import("./route");
  const res = await POST(post({ slug: "songchainn", wallet: W }, 19640));
  assert.equal(res.status, 200);
  assert.equal(tables.hearths[0].owner_wallet, W.toLowerCase());
  assert.equal(tables.hearths[0].owner_fid, null);
});

test("the same wallet again is a no-op; a different owner is never replaced", async () => {
  tables.hearths.push({ id: "s", slug: "songchainn", owner_wallet: W.toLowerCase() });
  tables.hearths.push({ id: "z", slug: "zao-music", owner_wallet: "0x1111111111111111111111111111111111111111" });
  const { POST } = await import("./route");
  assert.equal((await POST(post({ slug: "songchainn", wallet: W }, 19640))).status, 200);
  assert.equal((await POST(post({ slug: "zao-music", wallet: W }, 19640))).status, 400);
  assert.equal(tables.hearths[1].owner_wallet, "0x1111111111111111111111111111111111111111");
});

test("bad input and unknown slugs are refused", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(post({ slug: "songchainn", wallet: "nope" }, 19640))).status, 400);
  assert.equal((await POST(post({ slug: "nobody", wallet: W }, 19640))).status, 400);
});
