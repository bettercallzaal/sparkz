import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession, readSessionClaims } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { resetMemoryLimits } from "@/lib/memory-limit";
import { MAX_CODE_ATTEMPTS, checkCode, storeCode } from "@/lib/email-code";

// Email sign-in by one-time code: POST /api/auth/email/start and /verify, against an
// in-memory database and a stubbed mail API. Every value below is a throwaway.
const KEY = "test-only-session-secret-0123456789abcdef";
const EMAIL = "Person@Example.com";
const FID = 31337;

let tables: FakeTables;
const realFetch = globalThis.fetch;
let sent: { to: string[]; text: string }[] = [];
let mailDown = false;

function req(path: string, body: unknown, opts: { crossSite?: boolean; cookie?: string } = {}) {
  const h = new Headers({
    "content-type": "application/json",
    origin: opts.crossSite ? "https://evil.example" : "https://trysparkz.com",
    "sec-fetch-site": opts.crossSite ? "cross-site" : "same-origin",
    "x-forwarded-for": "10.1.0.1",
  });
  if (opts.cookie) h.set("cookie", `${SESSION_COOKIE}=${opts.cookie}`);
  return new NextRequest(`https://trysparkz.com${path}`, { method: "POST", headers: h, body: JSON.stringify(body) });
}

function sessionFrom(res: Response): string | undefined {
  return /sparkz_session=([^;]*)/.exec(res.headers.get("set-cookie") ?? "")?.[1];
}

function lastCode(): string {
  const m = /code is (\d{6})/.exec(sent.at(-1)?.text ?? "");
  assert.ok(m, "a code was emailed");
  return m[1];
}

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  process.env.RESEND_API_KEY = "test-only-not-a-key";
  process.env.SPARKZ_EMAIL_FROM = "Sparkz <signin@example.com>";
  tables = { accounts: [], account_identities: [], email_sign_in_codes: [] };
  setServiceClientForTests(fakeClient(tables));
  resetMemoryLimits();
  sent = [];
  mailDown = false;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(url), "https://api.resend.com/emails");
    if (mailDown) return new Response("{}", { status: 500 });
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ id: "x" }), { status: 200 });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.RESEND_API_KEY;
  delete process.env.SPARKZ_EMAIL_FROM;
  setServiceClientForTests(null);
});

test("start and verify are 404 while email sign-in is not configured", async () => {
  delete process.env.RESEND_API_KEY;
  const start = await import("./start/route");
  const verify = await import("./verify/route");
  assert.equal((await start.POST(req("/api/auth/email/start", { email: EMAIL }))).status, 404);
  assert.equal((await verify.POST(req("/api/auth/email/verify", { email: EMAIL, code: "123456" }))).status, 404);
  assert.equal(sent.length, 0);
});

test("start refuses a cross-site request and a bad email", async () => {
  const { POST } = await import("./start/route");
  assert.equal((await POST(req("/api/auth/email/start", { email: EMAIL }, { crossSite: true }))).status, 403);
  assert.equal((await POST(req("/api/auth/email/start", { email: "not-an-email" }))).status, 400);
  assert.equal((await POST(req("/api/auth/email/start", { email: EMAIL, extra: 1 }))).status, 400);
  assert.equal(sent.length, 0);
});

test("start emails a code, stores only hashes, and never returns the code", async () => {
  const { POST } = await import("./start/route");
  const res = await POST(req("/api/auth/email/start", { email: EMAIL }));
  assert.equal(res.status, 200);
  const code = lastCode();
  assert.deepEqual(sent[0].to, ["person@example.com"]);
  assert.ok(!JSON.stringify(await res.json()).includes(code));
  const row = tables.email_sign_in_codes[0];
  assert.ok(row);
  assert.ok(!JSON.stringify(row).toLowerCase().includes("person@example.com"));
  assert.ok(!JSON.stringify(row).includes(code));
});

test("start answers 502 when the mail service refuses", async () => {
  mailDown = true;
  const { POST } = await import("./start/route");
  const res = await POST(req("/api/auth/email/start", { email: EMAIL }));
  assert.equal(res.status, 502);
});

test("start limits codes per address", async () => {
  const { POST } = await import("./start/route");
  const statuses: number[] = [];
  for (let i = 0; i < 6; i++) statuses.push((await POST(req("/api/auth/email/start", { email: EMAIL }))).status);
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429]);
});

test("the right code signs in to a new account; the code works once", async () => {
  const start = await import("./start/route");
  const verify = await import("./verify/route");
  await start.POST(req("/api/auth/email/start", { email: EMAIL }));
  const code = lastCode();

  const res = await verify.POST(req("/api/auth/email/verify", { email: EMAIL, code }));
  assert.equal(res.status, 200);
  const claims = readSessionClaims(sessionFrom(res));
  assert.ok(claims?.accountId);
  assert.equal(claims.fid, null);
  assert.equal(tables.account_identities[0].subject, "person@example.com");

  const replay = await verify.POST(req("/api/auth/email/verify", { email: EMAIL, code }));
  assert.equal(replay.status, 401);
});

test("signing in again with the same email reaches the same account", async () => {
  const start = await import("./start/route");
  const verify = await import("./verify/route");
  const ids: string[] = [];
  for (let i = 0; i < 2; i++) {
    await start.POST(req("/api/auth/email/start", { email: EMAIL }));
    const res = await verify.POST(req("/api/auth/email/verify", { email: EMAIL.toLowerCase(), code: lastCode() }));
    ids.push(readSessionClaims(sessionFrom(res))?.accountId as string);
  }
  assert.equal(ids[0], ids[1]);
  assert.equal(tables.accounts.length, 1);
});

test("a wrong code is refused and sets no session", async () => {
  const start = await import("./start/route");
  const verify = await import("./verify/route");
  await start.POST(req("/api/auth/email/start", { email: EMAIL }));
  const wrong = lastCode() === "000000" ? "111111" : "000000";
  const res = await verify.POST(req("/api/auth/email/verify", { email: EMAIL, code: wrong }));
  assert.equal(res.status, 401);
  assert.equal(sessionFrom(res), undefined);
  assert.equal(tables.email_sign_in_codes[0].attempts, 1);
});

test("verify refuses a malformed code before touching the database", async () => {
  const { POST } = await import("./verify/route");
  assert.equal((await POST(req("/api/auth/email/verify", { email: EMAIL, code: "12345" }))).status, 400);
  assert.equal((await POST(req("/api/auth/email/verify", { email: EMAIL, code: "abcdef" }))).status, 400);
});

test("after five wrong tries the code is gone, even the right one", async () => {
  await storeCode(EMAIL, "424242");
  for (let i = 0; i < MAX_CODE_ATTEMPTS; i++) assert.equal(await checkCode(EMAIL, "000000"), "wrong");
  assert.equal(tables.email_sign_in_codes.length, 0);
  assert.equal(await checkCode(EMAIL, "424242"), "expired");
});

// Parallel checks against one code. The fake runs each query as one synchronous step, so
// a conditional update in it is atomic like one UPDATE in Postgres, while the awaits between
// queries still interleave the way parallel requests do. The spy counts the tries that got
// past the gate (an update that returned the row), which is when a compare happens.
function countClaims(): { claims: () => number } {
  let n = 0;
  const base = fakeClient(tables);
  setServiceClientForTests({
    from(table: string) {
      const q = base.from(table);
      const update = q.update.bind(q);
      q.update = (row: Record<string, unknown>) => {
        const out = update(row);
        type Res = { data: unknown };
        type Then = (ok?: (v: Res) => unknown, fail?: (e: unknown) => unknown) => PromiseLike<unknown>;
        const then = out.then.bind(out) as unknown as Then;
        const counted: Then = (ok, fail) =>
          then((res) => {
            if (table === "email_sign_in_codes" && Array.isArray(res.data)) n += res.data.length;
            return ok ? ok(res) : res;
          }, fail);
        out.then = counted as unknown as typeof out.then;
        return out;
      };
      return q;
    },
  });
  return { claims: () => n };
}

test("parallel wrong guesses get at most five compares between them", async () => {
  await storeCode(EMAIL, "424242");
  const spy = countClaims();
  const guesses = Array.from({ length: 20 }, (_, i) => String(100000 + i));
  const results = await Promise.all(guesses.map((g) => checkCode(EMAIL, g)));
  assert.ok(spy.claims() <= MAX_CODE_ATTEMPTS, `claims ${spy.claims()}`);
  assert.equal(results.filter((r) => r === "wrong").length, spy.claims());
  assert.ok(results.every((r) => r === "wrong" || r === "expired"));
  assert.equal(await checkCode(EMAIL, "424242"), "expired");
});

test("the right code sent many times at once signs in once", async () => {
  await storeCode(EMAIL, "424242");
  const spy = countClaims();
  const results = await Promise.all(Array.from({ length: 10 }, () => checkCode(EMAIL, "424242")));
  assert.equal(results.filter((r) => r === "ok").length, 1);
  assert.ok(spy.claims() <= MAX_CODE_ATTEMPTS);
  assert.equal(tables.email_sign_in_codes.length, 0);
});

test("an expired code is refused and removed", async () => {
  await storeCode(EMAIL, "424242");
  tables.email_sign_in_codes[0].expires_at = new Date(Date.now() - 1000).toISOString();
  assert.equal(await checkCode(EMAIL, "424242"), "expired");
  assert.equal(tables.email_sign_in_codes.length, 0);
});

test("link: a Farcaster session adds an email, and the new session keeps the FID", async () => {
  const start = await import("./start/route");
  const verify = await import("./verify/route");
  await start.POST(req("/api/auth/email/start", { email: EMAIL }));
  const res = await verify.POST(
    req("/api/auth/email/verify", { email: EMAIL, code: lastCode(), link: true }, { cookie: mintSession(FID) as string }),
  );
  assert.equal(res.status, 200);
  const claims = readSessionClaims(sessionFrom(res));
  assert.equal(claims?.fid, FID);
  assert.ok(claims?.accountId);
  assert.deepEqual(
    tables.account_identities.map((r) => r.provider).sort(),
    ["email", "farcaster"],
  );
});

test("link without a session is refused and does not use up the code", async () => {
  const start = await import("./start/route");
  const verify = await import("./verify/route");
  await start.POST(req("/api/auth/email/start", { email: EMAIL }));
  const code = lastCode();
  const res = await verify.POST(req("/api/auth/email/verify", { email: EMAIL, code, link: true }));
  assert.equal(res.status, 401);
  assert.equal(tables.email_sign_in_codes.length, 1);
});

test("link refuses an email that already signs in to another account", async () => {
  const start = await import("./start/route");
  const verify = await import("./verify/route");
  await start.POST(req("/api/auth/email/start", { email: EMAIL }));
  await verify.POST(req("/api/auth/email/verify", { email: EMAIL, code: lastCode() }));

  await start.POST(req("/api/auth/email/start", { email: EMAIL }));
  const res = await verify.POST(
    req("/api/auth/email/verify", { email: EMAIL, code: lastCode(), link: true }, { cookie: mintSession(FID) as string }),
  );
  assert.equal(res.status, 409);
  assert.equal(sessionFrom(res), undefined);
});
