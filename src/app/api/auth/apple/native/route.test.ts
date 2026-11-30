import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession, mintSignedValue, readSessionClaims } from "@/lib/session";
import { setAppleIdentityVerifierForTests } from "@/lib/apple-identity-token";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

const KEY = "test-only-session-secret-0123456789abcdef";
const FID = 5150;
let tables: FakeTables;
let verify: (token: string) => Promise<string | null>;

function request(body: unknown, cookie?: string) {
  const headers = new Headers({
    "content-type": "application/json",
    "sec-fetch-site": "same-origin",
  });
  if (cookie) headers.set("cookie", cookie);
  return new NextRequest("https://trysparkz.com/api/auth/apple/native", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function requestCookie(nonce: string, session?: string) {
  const values = [`sparkz_apple_native_nonce=${mintSignedValue({ p: "apple-native-nonce", n: nonce }, 300)}`];
  if (session) values.push(`${SESSION_COOKIE}=${session}`);
  return values.join("; ");
}

function cookieValue(res: Response, name: string): string | undefined {
  const all = res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie") ?? ""];
  for (const cookie of all) {
    const match = new RegExp(`(?:^|\\s|,)${name}=([^;]*)`).exec(cookie);
    if (match) return match[1];
  }
  return undefined;
}

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  process.env.SPARKZ_APPLE_CLIENT_ID = "com.trysparkz.signin";
  process.env.SPARKZ_APPLE_TEAM_ID = "test-team";
  process.env.SPARKZ_APPLE_KEY_ID = "test-key";
  process.env.SPARKZ_APPLE_PRIVATE_KEY = "test-private-key";
  tables = { accounts: [], account_identities: [] };
  setServiceClientForTests(fakeClient(tables));
  verify = async (token) => (token === "valid-test-identity-token-that-is-long" ? "apple-user-1" : null);
  setAppleIdentityVerifierForTests((token) => verify(token));
});

afterEach(() => {
  for (const key of [
    "SPARKZ_APPLE_CLIENT_ID",
    "SPARKZ_APPLE_TEAM_ID",
    "SPARKZ_APPLE_KEY_ID",
    "SPARKZ_APPLE_PRIVATE_KEY",
  ]) delete process.env[key];
  setAppleIdentityVerifierForTests(null);
  setServiceClientForTests(null);
});

test("native Apple: rejects malformed input with 400 and an invalid token with 401", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(request({ identityToken: "short" }))).status, 400);
  const nonce = "server-issued-nonce-0123456789";
  const invalid = await POST(request({ identityToken: "invalid-test-identity-token-that-is-long", nonce }, requestCookie(nonce)));
  assert.equal(invalid.status, 401);
  assert.equal(tables.accounts.length, 0);
});

test("native Apple: server challenge is required and bound to the token request", async () => {
  const { GET, POST } = await import("./route");
  const challenge = await GET();
  assert.equal(challenge.status, 200);
  const { nonce } = await challenge.json();
  assert.equal(typeof nonce, "string");
  const cookie = cookieValue(challenge, "sparkz_apple_native_nonce");
  assert.ok(cookie);
  const response = await POST(
    request({ identityToken: "valid-test-identity-token-that-is-long", nonce: "different-server-issued-nonce" }, `sparkz_apple_native_nonce=${cookie}`),
  );
  assert.equal(response.status, 401);
  assert.equal(tables.accounts.length, 0);
});

test("native Apple: verified token signs into the existing account flow", async () => {
  const { POST } = await import("./route");
  const nonce = "server-issued-nonce-0123456789";
  const response = await POST(
    request({ identityToken: "valid-test-identity-token-that-is-long", nonce }, requestCookie(nonce)),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, linked: false });
  assert.equal(readSessionClaims(cookieValue(response, SESSION_COOKIE))?.accountId, tables.accounts[0]?.id);
  assert.deepEqual(tables.account_identities.map((row) => `${row.provider}:${row.subject}`), ["apple:apple-user-1"]);
});

test("native Apple: link flag attaches Apple to the current Farcaster account", async () => {
  const { POST } = await import("./route");
  const nonce = "server-issued-nonce-0123456789";
  const response = await POST(
    request(
      { identityToken: "valid-test-identity-token-that-is-long", nonce, link: true },
      requestCookie(nonce, mintSession(FID) as string),
    ),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, linked: true });
  assert.equal(readSessionClaims(cookieValue(response, SESSION_COOKIE))?.fid, FID);
  assert.deepEqual(
    tables.account_identities.map((row) => `${row.provider}:${row.subject}`).sort(),
    ["apple:apple-user-1", `farcaster:${FID}`],
  );
});

test("native Apple: linking without a current same-site session is 401", async () => {
  const { POST } = await import("./route");
  const nonce = "server-issued-nonce-0123456789";
  assert.equal(
    (await POST(request({ identityToken: "valid-test-identity-token-that-is-long", nonce, link: true }, requestCookie(nonce)))).status,
    401,
  );
  assert.equal(tables.accounts.length, 0);
});
