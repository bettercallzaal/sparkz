import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession, mintSignedValue } from "@/lib/session";
import { DEVICE_COOKIE, MAX_DEVICES } from "@/lib/push-device";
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
function req(body: unknown, signedIn: boolean | number = false, opts: { device?: string; crossSite?: boolean } = {}) {
  const headers = new Headers({ "content-type": "application/json", origin: opts.crossSite ? "https://evil.example" : "https://trysparkz.com", "sec-fetch-site": opts.crossSite ? "cross-site" : "same-origin" });
  const cookies: string[] = [];
  if (signedIn) cookies.push(`${SESSION_COOKIE}=${mintSession(signedIn === true ? 19640 : signedIn)}`);
  if (opts.device) cookies.push(`${DEVICE_COOKIE}=${opts.device}`);
  if (cookies.length) headers.set("cookie", cookies.join("; "));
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
test("a cross-site registration is 403 and stores nothing", async () => {
  configure();
  const { POST } = await import("./route");
  const response = await POST(req({ token: "device-token", platform: "ios" }, true, { crossSite: true }));
  assert.equal(response.status, 403);
  assert.equal(tables.push_device_tokens.length, 0);
});

// Sign-out and account changes on one phone.
const deviceCookie = (res: { cookies: { get(name: string): { value: string } | undefined } }) => res.cookies.get(DEVICE_COOKIE)?.value;
function logoutReq(device?: string, crossSite = false) {
  const headers = new Headers({ origin: crossSite ? "https://evil.example" : "https://trysparkz.com", "sec-fetch-site": crossSite ? "cross-site" : "same-origin" });
  if (device) headers.set("cookie", `${DEVICE_COOKIE}=${device}`);
  return new NextRequest("https://trysparkz.com/api/auth/logout", { method: "POST", headers });
}
const A = 19640;
const B = 19641;

test("signing out unregisters this phone only, and the next person can register it", async () => {
  configure();
  const { POST } = await import("./route");
  const { POST: logout } = await import("../../auth/logout/route");
  tables.push_device_tokens.push({ id: "tablet", user_id: `fid:${A}`, token: "tablet-token", platform: "ios", updated_at: "2026-01-01T00:00:00.000Z" });
  const device = deviceCookie(await POST(req({ token: "phone", platform: "ios" }, A)));
  assert.ok(device);
  const out = await logout(logoutReq(device));
  assert.equal(out.status, 200);
  assert.equal(out.cookies.get(SESSION_COOKIE)?.value, "");
  assert.equal(deviceCookie(out), "");
  assert.deepEqual(tables.push_device_tokens.map((r) => r.id), ["tablet"]);
  assert.equal((await POST(req({ token: "phone", platform: "ios" }, B))).status, 200);
  assert.equal(tables.push_device_tokens.find((r) => r.token === "phone")?.user_id, `fid:${B}`);
});

test("a cross-site sign-out is 403 and keeps the registration", async () => {
  configure();
  const { POST } = await import("./route");
  const { POST: logout } = await import("../../auth/logout/route");
  const device = deviceCookie(await POST(req({ token: "phone", platform: "ios" }, A)));
  assert.equal((await logout(logoutReq(device, true))).status, 403);
  assert.equal(tables.push_device_tokens.length, 1);
});

test("a failed release still signs out and keeps the device cookie for the next try", async () => {
  configure();
  const { POST } = await import("./route");
  const { POST: logout } = await import("../../auth/logout/route");
  const device = deviceCookie(await POST(req({ token: "phone", platform: "ios" }, A)));
  setServiceClientForTests({ from: () => { throw new Error("database down"); } });
  const oldError = console.error;
  console.error = (() => {}) as typeof console.error;
  try {
    const out = await logout(logoutReq(device));
    assert.equal(out.status, 200);
    assert.equal(out.cookies.get(SESSION_COOKIE)?.value, "");
    assert.equal(deviceCookie(out), undefined);
  } finally { console.error = oldError; }
});

test("an account change without a sign-out moves the phone to the new account", async () => {
  configure();
  const { POST } = await import("./route");
  const device = deviceCookie(await POST(req({ token: "phone", platform: "ios" }, A)));
  const moved = await POST(req({ token: "phone", platform: "ios" }, B, { device }));
  assert.equal(moved.status, 200);
  assert.deepEqual(tables.push_device_tokens.map((r) => r.user_id), [`fid:${B}`]);
});

test("a device cookie for one phone, or a forged one, does not release another phone", async () => {
  configure();
  const { POST } = await import("./route");
  await POST(req({ token: "victim", platform: "ios" }, A));
  const own = deviceCookie(await POST(req({ token: "mine", platform: "ios" }, B)));
  assert.equal((await POST(req({ token: "victim", platform: "ios" }, B, { device: own }))).status, 409);
  const rowId = String(tables.push_device_tokens.find((r) => r.token === "victim")?.id);
  const forged = `${Buffer.from(JSON.stringify({ d: { kind: "push-device", rowId, userId: `fid:${A}` }, exp: 9999999999 })).toString("base64url")}.bad`;
  assert.equal((await POST(req({ token: "victim", platform: "ios" }, B, { device: forged }))).status, 409);
  const otherKind = mintSignedValue({ kind: "other", rowId, userId: `fid:${A}` }, 60)!;
  assert.equal((await POST(req({ token: "victim", platform: "ios" }, B, { device: otherKind }))).status, 409);
  assert.equal(tables.push_device_tokens.find((r) => r.token === "victim")?.user_id, `fid:${A}`);
});

test("a new token on the same phone replaces the old row", async () => {
  configure();
  const { POST } = await import("./route");
  const device = deviceCookie(await POST(req({ token: "old", platform: "ios" }, A)));
  await POST(req({ token: "new", platform: "ios" }, A, { device }));
  assert.deepEqual(tables.push_device_tokens.map((r) => r.token), ["new"]);
});

test("one person keeps at most MAX_DEVICES tokens, the newest, and nobody else's go", async () => {
  configure();
  const { POST } = await import("./route");
  tables.push_device_tokens.push({ id: "b", user_id: `fid:${B}`, token: "b", platform: "ios", updated_at: "2020-01-01T00:00:00.000Z" });
  for (let i = 0; i < MAX_DEVICES + 5; i++) {
    tables.push_device_tokens.push({ id: `r${i}`, user_id: `fid:${A}`, token: `t${i}`, platform: "ios", updated_at: new Date(Date.UTC(2026, 0, i + 1)).toISOString() });
  }
  assert.equal((await POST(req({ token: "latest", platform: "ios" }, A))).status, 200);
  const mine = tables.push_device_tokens.filter((r) => r.user_id === `fid:${A}`).map((r) => r.token);
  assert.equal(mine.length, MAX_DEVICES);
  assert.ok(mine.includes("latest") && mine.includes(`t${MAX_DEVICES + 4}`) && !mine.includes("t0"));
  assert.ok(tables.push_device_tokens.some((r) => r.id === "b"));
});
