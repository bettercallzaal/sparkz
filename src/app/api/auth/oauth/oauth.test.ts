import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession, mintSignedValue, readSessionClaims } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { resetMemoryLimits } from "@/lib/memory-limit";
import { OAUTH_STATE_COOKIE, setCodeExchangeForTests, type OAuthProvider } from "@/lib/sign-in-providers";

// Apple, Google and GitHub sign-in: GET /api/auth/oauth/<provider> and its callback. The
// code exchange is stubbed (setCodeExchangeForTests), so no provider is called. Every
// credential below is a throwaway string, never a real key.
const KEY = "test-only-session-secret-0123456789abcdef";
const FID = 5150;

let tables: FakeTables;
let exchanged: { provider: OAuthProvider; code: string; verifier: string | null }[] = [];
let subject: string | null = "user-1";
let exchangeThrows = false;

const ctx = (provider: string) => ({ params: Promise.resolve({ provider }) });

function get(path: string, cookies: Record<string, string> = {}, crossSite = false) {
  const h = new Headers({
    "sec-fetch-site": crossSite ? "cross-site" : "same-origin",
    "x-forwarded-for": "10.2.0.1",
  });
  const c = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ");
  if (c) h.set("cookie", c);
  return new NextRequest(`https://trysparkz.com${path}`, { headers: h });
}

function cookieValue(res: Response, name: string): string | undefined {
  const all = res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie") ?? ""];
  for (const c of all) {
    const m = new RegExp(`(?:^|\\s|,)${name}=([^;]*)`).exec(c);
    if (m) return m[1];
  }
  return undefined;
}

function stateCookie(provider: string, state: string, link: Record<string, unknown> | null = null) {
  return mintSignedValue({ p: provider, s: state, v: provider === "google" ? "verifier" : null, l: link }, 600) as string;
}

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  process.env.SPARKZ_GOOGLE_CLIENT_ID = "test-only-client-id";
  process.env.SPARKZ_GOOGLE_CLIENT_SECRET = "test-only-client-secret";
  process.env.SPARKZ_GITHUB_CLIENT_ID = "test-only-gh-id";
  process.env.SPARKZ_GITHUB_CLIENT_SECRET = "test-only-gh-secret";
  process.env.SPARKZ_GOOGLE_WEB_CLIENT_ID = "off";
  tables = { accounts: [], account_identities: [] };
  setServiceClientForTests(fakeClient(tables));
  resetMemoryLimits();
  exchanged = [];
  subject = "user-1";
  exchangeThrows = false;
  setCodeExchangeForTests(async (provider, code, verifier) => {
    exchanged.push({ provider, code, verifier });
    if (exchangeThrows) throw new Error("provider said no");
    return subject;
  });
});
afterEach(() => {
  for (const k of [
    "SPARKZ_GOOGLE_CLIENT_ID",
    "SPARKZ_GOOGLE_CLIENT_SECRET",
    "SPARKZ_GITHUB_CLIENT_ID",
    "SPARKZ_GITHUB_CLIENT_SECRET",
    "SPARKZ_GOOGLE_WEB_CLIENT_ID",
  ]) {
    delete process.env[k];
  }
  setCodeExchangeForTests(null);
  setServiceClientForTests(null);
});

test("start: 404 for an unknown provider and for one with no keys (Apple here)", async () => {
  const { GET } = await import("./[provider]/route");
  assert.equal((await GET(get("/api/auth/oauth/myspace"), ctx("myspace"))).status, 404);
  assert.equal((await GET(get("/api/auth/oauth/apple"), ctx("apple"))).status, 404);
  delete process.env.SPARKZ_GOOGLE_CLIENT_SECRET;
  assert.equal((await GET(get("/api/auth/oauth/google"), ctx("google"))).status, 404);
});

test("start: sends the browser to Google with state and PKCE, and sets the signed state cookie", async () => {
  const { GET } = await import("./[provider]/route");
  const res = await GET(get("/api/auth/oauth/google"), ctx("google"));
  assert.equal(res.status, 303);
  const to = new URL(res.headers.get("location") as string);
  assert.equal(to.host, "accounts.google.com");
  assert.equal(to.searchParams.get("redirect_uri"), "https://trysparkz.com/api/auth/oauth/google/callback");
  assert.ok(to.searchParams.get("state"));
  assert.equal(to.searchParams.get("code_challenge_method"), "S256");
  assert.ok(cookieValue(res, OAUTH_STATE_COOKIE));
});

test("start: GitHub asks for no scopes", async () => {
  const { GET } = await import("./[provider]/route");
  const res = await GET(get("/api/auth/oauth/github"), ctx("github"));
  const to = new URL(res.headers.get("location") as string);
  assert.equal(to.host, "github.com");
  assert.equal(to.searchParams.get("scope"), null);
});

test("start: a link needs a same-site session", async () => {
  const { GET } = await import("./[provider]/route");
  const none = await GET(get("/api/auth/oauth/google?link=1"), ctx("google"));
  assert.match(none.headers.get("location") as string, /signin=needs-session/);
  const crossSite = await GET(
    get("/api/auth/oauth/google?link=1", { [SESSION_COOKIE]: mintSession(FID) as string }, true),
    ctx("google"),
  );
  assert.match(crossSite.headers.get("location") as string, /signin=needs-session/);
  const ok = await GET(get("/api/auth/oauth/google?link=1", { [SESSION_COOKIE]: mintSession(FID) as string }), ctx("google"));
  assert.equal(new URL(ok.headers.get("location") as string).host, "accounts.google.com");
});

test("start: a bad query is a 400", async () => {
  const { GET } = await import("./[provider]/route");
  assert.equal((await GET(get("/api/auth/oauth/google?link=yes"), ctx("google"))).status, 400);
});

test("callback: signs in to a new account and clears the state cookie", async () => {
  const { GET } = await import("./[provider]/callback/route");
  const res = await GET(
    get("/api/auth/oauth/google/callback?code=c1&state=s1", { [OAUTH_STATE_COOKIE]: stateCookie("google", "s1") }),
    ctx("google"),
  );
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "https://trysparkz.com/profile?signin=ok");
  assert.deepEqual(exchanged, [{ provider: "google", code: "c1", verifier: "verifier" }]);
  const claims = readSessionClaims(cookieValue(res, SESSION_COOKIE));
  assert.ok(claims?.accountId);
  assert.equal(cookieValue(res, OAUTH_STATE_COOKIE), "");
  // The page that lands reads this to tell other tabs, so it must not be httpOnly.
  const marker = res.headers.getSetCookie().find((c) => c.startsWith("sparkz_signed_in=1"));
  assert.ok(marker);
  assert.doesNotMatch(marker, /httponly/i);
  assert.deepEqual(tables.account_identities.map((r) => `${r.provider}:${r.subject}`), ["google:user-1"]);
});

test("callback: refuses a missing or mismatched state, or a state for another provider", async () => {
  const { GET } = await import("./[provider]/callback/route");
  const cases = [
    get("/api/auth/oauth/google/callback?code=c&state=s1"),
    get("/api/auth/oauth/google/callback?code=c&state=s2", { [OAUTH_STATE_COOKIE]: stateCookie("google", "s1") }),
    get("/api/auth/oauth/google/callback?code=c&state=s1", { [OAUTH_STATE_COOKIE]: stateCookie("github", "s1") }),
    get("/api/auth/oauth/google/callback?code=c&state=s1", { [OAUTH_STATE_COOKIE]: "forged.value" }),
  ];
  for (const r of cases) {
    const res = await GET(r, ctx("google"));
    assert.match(res.headers.get("location") as string, /signin=failed/);
    assert.equal(cookieValue(res, SESSION_COOKIE), undefined);
    assert.equal(cookieValue(res, "sparkz_signed_in"), undefined);
  }
  assert.equal(exchanged.length, 0);
});

test("callback: the person cancelling at the provider is reported plainly", async () => {
  const { GET } = await import("./[provider]/callback/route");
  const res = await GET(get("/api/auth/oauth/github/callback?error=access_denied&state=s1"), ctx("github"));
  assert.match(res.headers.get("location") as string, /signin=cancelled/);
});

test("callback: a refused or failing code exchange signs nobody in", async () => {
  const { GET } = await import("./[provider]/callback/route");
  subject = null;
  let res = await GET(
    get("/api/auth/oauth/github/callback?code=c&state=s1", { [OAUTH_STATE_COOKIE]: stateCookie("github", "s1") }),
    ctx("github"),
  );
  assert.match(res.headers.get("location") as string, /signin=failed/);
  exchangeThrows = true;
  res = await GET(
    get("/api/auth/oauth/github/callback?code=c&state=s1", { [OAUTH_STATE_COOKIE]: stateCookie("github", "s1") }),
    ctx("github"),
  );
  assert.match(res.headers.get("location") as string, /signin=failed/);
  assert.equal(cookieValue(res, SESSION_COOKIE), undefined);
  assert.equal(tables.accounts.length, 0);
});

test("callback: a link adds the provider to the Farcaster account and keeps the FID", async () => {
  const { GET } = await import("./[provider]/callback/route");
  const res = await GET(
    get("/api/auth/oauth/github/callback?code=c&state=s1", {
      [OAUTH_STATE_COOKIE]: stateCookie("github", "s1", { fid: FID }),
    }),
    ctx("github"),
  );
  assert.match(res.headers.get("location") as string, /signin=linked/);
  const claims = readSessionClaims(cookieValue(res, SESSION_COOKIE));
  assert.equal(claims?.fid, FID);
  assert.deepEqual(
    tables.account_identities.map((r) => `${r.provider}:${r.subject}`).sort(),
    [`farcaster:${FID}`, "github:user-1"],
  );
});

test("callback: a link to a provider account that belongs to someone else is refused", async () => {
  const { GET } = await import("./[provider]/callback/route");
  await GET(
    get("/api/auth/oauth/github/callback?code=c&state=s1", { [OAUTH_STATE_COOKIE]: stateCookie("github", "s1") }),
    ctx("github"),
  );
  const res = await GET(
    get("/api/auth/oauth/github/callback?code=c&state=s2", {
      [OAUTH_STATE_COOKIE]: stateCookie("github", "s2", { fid: FID }),
    }),
    ctx("github"),
  );
  assert.match(res.headers.get("location") as string, /signin=taken/);
  assert.equal(cookieValue(res, SESSION_COOKIE), undefined);
});

test("providers: all off with no keys; on with keys, and lists what a session has linked", async () => {
  const { GET } = await import("../providers/route");
  for (const k of ["SPARKZ_GOOGLE_CLIENT_ID", "SPARKZ_GITHUB_CLIENT_ID"]) delete process.env[k];
  let body = await (await GET(get("/api/auth/providers"))).json();
  assert.deepEqual(body.data, { providers: { apple: false, google: false, github: false, email: false }, linked: [] });

  process.env.SPARKZ_GITHUB_CLIENT_ID = "test-only-gh-id";
  tables.accounts.push({ id: "55555555-5555-4555-8555-555555555555" });
  tables.account_identities.push(
    { account_id: "55555555-5555-4555-8555-555555555555", provider: "farcaster", subject: String(FID), created_at: "1" },
    { account_id: "55555555-5555-4555-8555-555555555555", provider: "github", subject: "9", created_at: "2" },
  );
  body = await (await GET(get("/api/auth/providers", { [SESSION_COOKIE]: mintSession(FID) as string }))).json();
  assert.equal(body.data.providers.github, true);
  assert.equal(body.data.providers.google, false);
  assert.deepEqual(
    body.data.linked.map((l: { provider: string }) => l.provider).sort(),
    ["farcaster", "github"],
  );
});

test("providers: googleWeb gives the public id only while the usual Google keys are off", async () => {
  const { GET } = await import("../providers/route");
  process.env.SPARKZ_GOOGLE_WEB_CLIENT_ID = "123-web.apps.googleusercontent.com";
  let body = await (await GET(get("/api/auth/providers"))).json();
  assert.equal("googleWeb" in body.data, false);
  delete process.env.SPARKZ_GOOGLE_CLIENT_SECRET;
  body = await (await GET(get("/api/auth/providers"))).json();
  assert.equal(body.data.googleWeb, "123-web.apps.googleusercontent.com");
  assert.equal("googleNative" in body.data, false);
});

test("providers: googleNative shows only while the iOS client id is set", async () => {
  const { GET } = await import("../providers/route");
  delete process.env.SPARKZ_GOOGLE_IOS_CLIENT_ID;
  let body = await (await GET(get("/api/auth/providers"))).json();
  assert.equal("googleNative" in body.data, false);
  process.env.SPARKZ_GOOGLE_IOS_CLIENT_ID = "test-only-ios-id";
  body = await (await GET(get("/api/auth/providers"))).json();
  assert.equal(body.data.googleNative, true);
  delete process.env.SPARKZ_GOOGLE_IOS_CLIENT_ID;
});
