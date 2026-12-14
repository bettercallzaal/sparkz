import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

const KEY = "test-only-session-secret-0123456789abcdef";
let tables: FakeTables;
function configure() {
  process.env.FIREBASE_PROJECT_ID = "test-project";
  process.env.FIREBASE_CLIENT_EMAIL = "test@example.invalid";
  process.env.FIREBASE_PRIVATE_KEY = "test-key";
}
beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  delete process.env.FIREBASE_PROJECT_ID;
  delete process.env.FIREBASE_CLIENT_EMAIL;
  delete process.env.FIREBASE_PRIVATE_KEY;
  tables = { push_device_tokens: [] };
  setServiceClientForTests(fakeClient(tables, { push_device_tokens: [["token"]] }));
});
function req(body: unknown, signedIn = false) {
  const headers = new Headers({ "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (signedIn) headers.set("cookie", `${SESSION_COOKIE}=${mintSession(19640)}`);
  return new NextRequest("https://trysparkz.com/api/push/device", { method: "POST", headers, body: JSON.stringify(body) });
}
test("token registration is 401 without a session", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(req({ token: "device-token", platform: "ios" }))).status, 401);
  assert.equal(tables.push_device_tokens.length, 0);
});
test("token registration is 400 on invalid input", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(req({ token: "", platform: "ios" }, true))).status, 400);
  assert.equal(tables.push_device_tokens.length, 0);
});
test("token registration stores the signed-in user's device", async () => {
  configure();
  const { POST } = await import("./route");
  const response = await POST(req({ token: "device-token", platform: "ios" }, true));
  assert.equal(response.status, 200);
  assert.equal(tables.push_device_tokens[0].user_id, "fid:19640");
});
test("a token that belongs to another user is 409 and that user's row is untouched", async () => {
  configure();
  tables.push_device_tokens.push({ id: "row-b", user_id: "fid:1", token: "device-token", platform: "android", updated_at: "2026-01-01T00:00:00.000Z" });
  const { POST } = await import("./route");
  const response = await POST(req({ token: "device-token", platform: "ios" }, true));
  assert.equal(response.status, 409);
  assert.equal(tables.push_device_tokens.length, 1);
  assert.deepEqual(tables.push_device_tokens[0], { id: "row-b", user_id: "fid:1", token: "device-token", platform: "android", updated_at: "2026-01-01T00:00:00.000Z" });
});
test("the same user registering their token again refreshes it, with no second row", async () => {
  configure();
  tables.push_device_tokens.push({ id: "row-a", user_id: "fid:19640", token: "device-token", platform: "android", updated_at: "2026-01-01T00:00:00.000Z" });
  const { POST } = await import("./route");
  const response = await POST(req({ token: "device-token", platform: "ios" }, true));
  assert.equal(response.status, 200);
  assert.equal(tables.push_device_tokens.length, 1);
  assert.equal(tables.push_device_tokens[0].user_id, "fid:19640");
  assert.equal(tables.push_device_tokens[0].platform, "ios");
  assert.notEqual(tables.push_device_tokens[0].updated_at, "2026-01-01T00:00:00.000Z");
});
