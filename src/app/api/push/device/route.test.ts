import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

const KEY = "test-only-session-secret-0123456789abcdef";
let tables: FakeTables;
beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  delete process.env.FIREBASE_PROJECT_ID;
  delete process.env.FIREBASE_CLIENT_EMAIL;
  delete process.env.FIREBASE_PRIVATE_KEY;
  tables = { push_device_tokens: [] };
  setServiceClientForTests(fakeClient(tables));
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
  process.env.FIREBASE_PROJECT_ID = "test-project";
  process.env.FIREBASE_CLIENT_EMAIL = "test@example.invalid";
  process.env.FIREBASE_PRIVATE_KEY = "test-key";
  const { POST } = await import("./route");
  const response = await POST(req({ token: "device-token", platform: "ios" }, true));
  assert.equal(response.status, 200);
  assert.equal(tables.push_device_tokens[0].user_id, "fid:19640");
});
