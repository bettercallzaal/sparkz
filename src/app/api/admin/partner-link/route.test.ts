import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { mintSession, SESSION_COOKIE } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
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
  return new NextRequest("https://trysparkz.com/api/admin/partner-link", { method: "POST", headers, body: JSON.stringify(body) });
}

test("signed out or not an admin: refused before any change", async () => {
  tables.hearths.push({ id: "i", slug: "iman-afrikah", metadata: { about: "x" } });
  const { POST } = await import("./route");
  assert.equal((await POST(post({ slug: "iman-afrikah", artist_id: "3" }))).status, 401);
  // 401 today; 403 once the admin-access hardening lands. Either way: refused, nothing written.
  assert.ok([401, 403].includes((await POST(post({ slug: "iman-afrikah", artist_id: "3" }, 12345))).status));
  assert.deepEqual(tables.hearths[0].metadata, { about: "x" });
});

test("an admin links an existing Hearth to its SONGCHAINN artist, other metadata kept", async () => {
  tables.hearths.push({ id: "i", slug: "iman-afrikah", metadata: { about: "x", review: "approved" } });
  const { POST } = await import("./route");
  const res = await POST(post({ slug: "iman-afrikah", artist_id: "3" }, 19640));
  assert.equal(res.status, 200);
  assert.deepEqual(tables.hearths[0].metadata, { about: "x", review: "approved", partner: "songchainn", songchainn_artist_id: "3" });
});

test("refused when another Hearth already holds that artist", async () => {
  tables.hearths.push(
    { id: "a", slug: "iman-afrikah-2", metadata: { partner: "songchainn", songchainn_artist_id: "3" } },
    { id: "i", slug: "iman-afrikah", metadata: {} },
  );
  const { POST } = await import("./route");
  assert.equal((await POST(post({ slug: "iman-afrikah", artist_id: "3" }, 19640))).status, 400);
  assert.deepEqual(tables.hearths[1].metadata, {});
});

test("refused when the Hearth is linked to a different artist; the same artist again is fine", async () => {
  tables.hearths.push({ id: "i", slug: "iman-afrikah", metadata: { partner: "songchainn", songchainn_artist_id: "3" } });
  const { POST } = await import("./route");
  assert.equal((await POST(post({ slug: "iman-afrikah", artist_id: "4" }, 19640))).status, 400);
  assert.equal((await POST(post({ slug: "iman-afrikah", artist_id: "3" }, 19640))).status, 200);
});

test("unknown slug is a 400, nothing written", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(post({ slug: "nope", artist_id: "3" }, 19640))).status, 400);
});
