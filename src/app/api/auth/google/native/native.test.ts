import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign as cryptoSign, type KeyObject } from "node:crypto";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession, mintSignedValue, readSessionClaims } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { resetMemoryLimits } from "@/lib/memory-limit";
import { GOOGLE_NONCE_COOKIE, setGoogleKeysForTests } from "@/lib/google-native";
import { GET, POST } from "./route";

// Native Google sign-in (ORD-1337). Google's keys are a throwaway RSA pair made
// here, served through setGoogleKeysForTests, so no network and no real key is involved.
const KEY = "test-only-session-secret-0123456789abcdef";
const FID = 5150;
const KID = "test-kid";
const IOS_ID = "123-ios.apps.googleusercontent.com";

let tables: FakeTables;
let privateKey: KeyObject;
let otherKey: KeyObject;

function makeKeys() {
  const a = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const b = generateKeyPairSync("rsa", { modulusLength: 2048 });
  privateKey = a.privateKey;
  otherKey = b.privateKey;
  const jwk = a.publicKey.export({ format: "jwk" });
  setGoogleKeysForTests(async () => [{ ...jwk, kid: KID, alg: "RS256" }]);
}

function b64(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj)).toString("base64url");
}

function token(claims: Record<string, unknown>, opts: { key?: KeyObject; kid?: string; alg?: string } = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64({ alg: opts.alg ?? "RS256", kid: opts.kid ?? KID });
  const payload = b64({ iss: "https://accounts.google.com", aud: IOS_ID, sub: "google-user-1", iat: now, exp: now + 600, ...claims });
  const sig = cryptoSign("RSA-SHA256", Buffer.from(`${header}.${payload}`), opts.key ?? privateKey).toString("base64url");
  return `${header}.${payload}.${sig}`;
}

function cookieValue(res: Response, name: string): string | undefined {
  const all = res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie") ?? ""];
  for (const c of all) {
    const m = new RegExp(`(?:^|\\s|,)${name}=([^;]*)`).exec(c);
    if (m) return m[1];
  }
  return undefined;
}

function req(method: "GET" | "POST", body?: unknown, cookies: Record<string, string> = {}, crossSite = false) {
  const h = new Headers({
    "sec-fetch-site": crossSite ? "cross-site" : "same-origin",
    "x-forwarded-for": "10.3.0.1",
    "content-type": "application/json",
  });
  const c = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ");
  if (c) h.set("cookie", c);
  return new NextRequest("https://trysparkz.com/api/auth/google/native", {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

// One full nonce step: the nonce the app would hash, and the cookie the server set.
async function startNonce(): Promise<{ nonce: string; cookie: string }> {
  const res = await GET(req("GET"));
  assert.equal(res.status, 200);
  const body = await res.json();
  const cookie = cookieValue(res, GOOGLE_NONCE_COOKIE);
  assert.ok(cookie);
  return { nonce: body.data.nonce, cookie: cookie as string };
}

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  process.env.SPARKZ_GOOGLE_IOS_CLIENT_ID = IOS_ID;
  process.env.SPARKZ_GOOGLE_WEB_CLIENT_ID = "off"; // the built-in web id is not used here
  tables = { accounts: [], account_identities: [], email_sign_in_codes: [] };
  setServiceClientForTests(fakeClient(tables));
  resetMemoryLimits();
  makeKeys();
});
afterEach(() => {
  delete process.env.SPARKZ_GOOGLE_IOS_CLIENT_ID;
  delete process.env.SPARKZ_GOOGLE_WEB_CLIENT_ID;
  setGoogleKeysForTests(null);
  setServiceClientForTests(null);
});

test("signs in to a new account with provider google, and clears the nonce cookie", async () => {
  const { nonce, cookie } = await startNonce();
  const res = await POST(req("POST", { idToken: token({ nonce: nonce }) }, { [GOOGLE_NONCE_COOKIE]: cookie }));
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data, { signedIn: true, linked: false });
  assert.ok(readSessionClaims(cookieValue(res, SESSION_COOKIE))?.accountId);
  assert.equal(cookieValue(res, GOOGLE_NONCE_COOKIE), "");
  assert.deepEqual(tables.account_identities.map((r) => `${r.provider}:${r.subject}`), ["google:google-user-1"]);
});

test("the same Google user from the web flow lands on the same account", async () => {
  tables.accounts.push({ id: "66666666-6666-4666-8666-666666666666" });
  tables.account_identities.push({
    account_id: "66666666-6666-4666-8666-666666666666",
    provider: "google",
    subject: "google-user-1",
    created_at: "1",
  });
  const { nonce, cookie } = await startNonce();
  const res = await POST(req("POST", { idToken: token({ nonce: nonce }) }, { [GOOGLE_NONCE_COOKIE]: cookie }));
  assert.equal(readSessionClaims(cookieValue(res, SESSION_COOKIE))?.accountId, "66666666-6666-4666-8666-666666666666");
  assert.equal(tables.accounts.length, 1);
});

test("refuses any audience that is not the iOS client id", async () => {
  const s = await startNonce();
  const res = await POST(
    req("POST", { idToken: token({ nonce: s.nonce, aud: "someone-else.apps.googleusercontent.com" }) }, { [GOOGLE_NONCE_COOKIE]: s.cookie }),
  );
  assert.equal(res.status, 401);
  assert.equal(cookieValue(res, SESSION_COOKIE), undefined);
});

test("the website's own client id is accepted, with or without the iOS one", async () => {
  process.env.SPARKZ_GOOGLE_WEB_CLIENT_ID = "123-web.apps.googleusercontent.com";
  try {
    for (const iosToo of [true, false]) {
      if (!iosToo) delete process.env.SPARKZ_GOOGLE_IOS_CLIENT_ID;
      const s = await startNonce();
      const res = await POST(
        req("POST", { idToken: token({ nonce: s.nonce, aud: "123-web.apps.googleusercontent.com" }) }, { [GOOGLE_NONCE_COOKIE]: s.cookie }),
      );
      assert.equal(res.status, 200);
    }
    const s = await startNonce();
    const res = await POST(req("POST", { idToken: token({ nonce: s.nonce }) }, { [GOOGLE_NONCE_COOKIE]: s.cookie }));
    assert.equal(res.status, 401, "an iOS token is refused once the iOS id is off");
  } finally {
    process.env.SPARKZ_GOOGLE_WEB_CLIENT_ID = "off";
  }
});

test("accepts the bare accounts.google.com issuer form too", async () => {
  const s = await startNonce();
  const res = await POST(req("POST", { idToken: token({ nonce: s.nonce, iss: "accounts.google.com" }) }, { [GOOGLE_NONCE_COOKIE]: s.cookie }));
  assert.equal(res.status, 200);
});

test("refuses a forged signature, an unknown key, alg none, a wrong issuer, an old or expired token", async () => {
  const now = Math.floor(Date.now() / 1000);
  const bad: ((n: string) => string)[] = [
    (n) => token({ nonce: n }, { key: otherKey }),
    (n) => token({ nonce: n }, { kid: "unknown" }),
    (n) => token({ nonce: n }, { alg: "none" }),
    (n) => token({ nonce: n, iss: "https://evil.example" }),
    (n) => token({ nonce: n, iss: "https://accounts.google.com.evil.example" }),
    (n) => token({ nonce: n, iat: now - 3600 }),
    (n) => token({ nonce: n, exp: now - 1 }),
    (n) => token({ nonce: n, exp: now }),
    (n) => token({ nonce: n, iat: now + 3600 }),
    (n) => token({ nonce: n, iat: now + 30, exp: now + 10 }),
    (n) => token({ nonce: n, aud: [IOS_ID, "stranger.apps.googleusercontent.com"] }),
    (n) => token({ nonce: n, sub: "" }),
    () => "not.a.token-that-google-would-ever-sign",
  ];
  for (const make of bad) {
    const { nonce, cookie } = await startNonce();
    const res = await POST(req("POST", { idToken: make(nonce) }, { [GOOGLE_NONCE_COOKIE]: cookie }));
    assert.equal(res.status, 401);
    assert.equal(cookieValue(res, SESSION_COOKIE), undefined);
  }
  assert.equal(tables.accounts.length, 0);
});

test("refuses a missing, forged or wrong nonce, and a replay of the same nonce", async () => {
  const { nonce, cookie } = await startNonce();
  const good = token({ nonce: nonce });
  assert.equal((await POST(req("POST", { idToken: good }))).status, 401);
  assert.equal((await POST(req("POST", { idToken: good }, { [GOOGLE_NONCE_COOKIE]: "forged.value" }))).status, 401);

  const other = await startNonce();
  const wrong = await POST(req("POST", { idToken: token({ nonce: nonce }) }, { [GOOGLE_NONCE_COOKIE]: other.cookie }));
  assert.equal(wrong.status, 401);

  assert.equal((await POST(req("POST", { idToken: good }, { [GOOGLE_NONCE_COOKIE]: cookie }))).status, 200);
  const replay = await POST(req("POST", { idToken: good }, { [GOOGLE_NONCE_COOKIE]: cookie }));
  assert.equal(replay.status, 401);
});

test("link: 401 with no session before the nonce or token is read", async () => {
  const { nonce, cookie } = await startNonce();
  const res = await POST(
    req("POST", { idToken: token({ nonce: nonce }), link: true }, { [GOOGLE_NONCE_COOKIE]: cookie }),
  );
  assert.equal(res.status, 401);
  // The nonce was not used up by the refused link, so the same attempt can still sign in.
  const again = await POST(req("POST", { idToken: token({ nonce: nonce }) }, { [GOOGLE_NONCE_COOKIE]: cookie }));
  assert.equal(again.status, 200);
});

test("link: adds Google to the Farcaster account and keeps the FID; refuses one owned by another account", async () => {
  let s = await startNonce();
  let res = await POST(
    req(
      "POST",
      { idToken: token({ nonce: s.nonce }), link: true },
      { [GOOGLE_NONCE_COOKIE]: s.cookie, [SESSION_COOKIE]: mintSession(FID) as string },
    ),
  );
  assert.equal(res.status, 200);
  assert.equal(readSessionClaims(cookieValue(res, SESSION_COOKIE))?.fid, FID);
  assert.deepEqual(
    tables.account_identities.map((r) => `${r.provider}:${r.subject}`).sort(),
    [`farcaster:${FID}`, "google:google-user-1"],
  );

  s = await startNonce();
  res = await POST(
    req(
      "POST",
      { idToken: token({ nonce: s.nonce }), link: true },
      { [GOOGLE_NONCE_COOKIE]: s.cookie, [SESSION_COOKIE]: mintSession(9999) as string },
    ),
  );
  assert.equal(res.status, 409);
});

test("refuses cross-site calls, bad input, and answers 404 when sessions or the iOS client id are not configured", async () => {
  assert.equal((await GET(req("GET", undefined, {}, true))).status, 403);
  assert.equal((await POST(req("POST", { idToken: "x".repeat(40) }, {}, true))).status, 403);
  assert.equal((await POST(req("POST", { idToken: "short" }))).status, 400);
  assert.equal((await POST(req("POST", { idToken: "x".repeat(40), extra: 1 }))).status, 400);
  delete process.env.SPARKZ_SESSION_SECRET;
  assert.equal((await GET(req("GET"))).status, 404);
  assert.equal((await POST(req("POST", { idToken: "x".repeat(40) }))).status, 404);
  process.env.SPARKZ_SESSION_SECRET = KEY;
  delete process.env.SPARKZ_GOOGLE_IOS_CLIENT_ID;
  assert.equal((await GET(req("GET"))).status, 404);
  assert.equal((await POST(req("POST", { idToken: "x".repeat(40) }))).status, 404);
});

// The nonce is single use across server instances (Codex grade on 18036afe): it lives in
// the database, not in one process's memory.
test("a replay on another server instance is refused: the nonce lives in the shared store", async () => {
  const { nonce, cookie } = await startNonce();
  assert.equal(tables.email_sign_in_codes.length, 1);
  const good = token({ nonce: nonce });
  // Instance A takes it.
  setServiceClientForTests(fakeClient(tables));
  assert.equal((await POST(req("POST", { idToken: good }, { [GOOGLE_NONCE_COOKIE]: cookie }))).status, 200);
  assert.equal(tables.email_sign_in_codes.length, 0);
  // Instance B: a fresh client and fresh process state over the same database.
  setServiceClientForTests(fakeClient(tables));
  resetMemoryLimits();
  const replay = await POST(req("POST", { idToken: good }, { [GOOGLE_NONCE_COOKIE]: cookie }));
  assert.equal(replay.status, 401);
  assert.equal(cookieValue(replay, SESSION_COOKIE), undefined);
});

test("two requests with the same nonce at once: exactly one signs in", async () => {
  const { nonce, cookie } = await startNonce();
  const good = token({ nonce: nonce });
  const results = await Promise.all([
    POST(req("POST", { idToken: good }, { [GOOGLE_NONCE_COOKIE]: cookie })),
    POST(req("POST", { idToken: good }, { [GOOGLE_NONCE_COOKIE]: cookie })),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 401]);
});

test("a validly signed cookie whose nonce was never stored, or has expired, is refused", async () => {
  const forged = mintSignedValue({ n: "never-issued-nonce" }, 600) as string;
  const res = await POST(req("POST", { idToken: token({ nonce: "never-issued-nonce" }) }, { [GOOGLE_NONCE_COOKIE]: forged }));
  assert.equal(res.status, 401);

  const { nonce, cookie } = await startNonce();
  tables.email_sign_in_codes[0].expires_at = new Date(Date.now() - 1000).toISOString();
  const late = await POST(req("POST", { idToken: token({ nonce: nonce }) }, { [GOOGLE_NONCE_COOKIE]: cookie }));
  assert.equal(late.status, 401);
});

test("issuing a nonce clears expired rows and leaves live email codes alone", async () => {
  tables.email_sign_in_codes.push(
    { email_hash: "a".repeat(64), code_hash: "b".repeat(64), attempts: 0, expires_at: new Date(Date.now() - 1000).toISOString() },
    { email_hash: "c".repeat(64), code_hash: "d".repeat(64), attempts: 0, expires_at: new Date(Date.now() + 60_000).toISOString() },
  );
  await startNonce();
  // Compare whole hashes: the new nonce row's hash is random hex, so its first
  // character is "a" one run in 16, which made a first-character check flaky (as #518).
  const hashes = tables.email_sign_in_codes.map((r) => String(r.email_hash));
  assert.ok(!hashes.includes("a".repeat(64)));
  assert.ok(hashes.includes("c".repeat(64)));
  assert.equal(tables.email_sign_in_codes.length, 2);
});

test("the same verified email under a different Google subject does not reach the existing account", async () => {
  tables.accounts.push({ id: "77777777-7777-4777-8777-777777777777" });
  tables.account_identities.push({
    account_id: "77777777-7777-4777-8777-777777777777",
    provider: "google",
    subject: "victim-sub",
    created_at: "1",
  });
  tables.account_identities.push({
    account_id: "77777777-7777-4777-8777-777777777777",
    provider: "email",
    subject: "victim@example.com",
    created_at: "1",
  });
  const { nonce, cookie } = await startNonce();
  const res = await POST(
    req("POST", { idToken: token({ nonce, sub: "attacker-sub", email: "victim@example.com", email_verified: true }) }, { [GOOGLE_NONCE_COOKIE]: cookie }),
  );
  assert.equal(res.status, 200);
  const claims = readSessionClaims(cookieValue(res, SESSION_COOKIE));
  assert.ok(claims?.accountId);
  assert.notEqual(claims?.accountId, "77777777-7777-4777-8777-777777777777");
  assert.equal(tables.accounts.length, 2);
  assert.deepEqual(
    tables.account_identities.filter((r) => r.account_id === "77777777-7777-4777-8777-777777777777").map((r) => r.subject),
    ["victim-sub", "victim@example.com"],
  );
});
