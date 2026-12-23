import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { memoryLimitHit, resetMemoryLimits, SIGN_IN_LIMIT } from "@/lib/memory-limit";
import { durableLimitHit } from "@/lib/rate-limit";

// ORD-2296: email sign-in start and Hypersnap submit use the shared durable limiter
// (rate_limit_hit, migration 0029), not a per-process window.
let tables: FakeTables;
const realFetch = globalThis.fetch;
let rpcCalls: { name: string; key: unknown }[] = [];

function withRpcSpy(client: ReturnType<typeof fakeClient>) {
  return {
    ...client,
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, key: args.p_key });
      return client.rpc(name, args);
    },
  };
}

beforeEach(() => {
  resetMemoryLimits();
  rpcCalls = [];
  tables = { email_sign_in_codes: [], accounts: [], account_identities: [] };
  setServiceClientForTests(withRpcSpy(fakeClient(tables)));
  process.env.SPARKZ_SESSION_SECRET = "test-only-session-secret-0123456789abcdef";
  process.env.RESEND_API_KEY = "test-only-not-a-key";
  process.env.SPARKZ_EMAIL_FROM = "Sparkz <signin@example.com>";
});
afterEach(() => {
  setServiceClientForTests(null);
  globalThis.fetch = realFetch;
});

test("durableLimitHit trips at the limit, does not count refused calls, and recovers", async () => {
  for (let i = 0; i < 3; i++) assert.equal(await durableLimitHit("k", 3, 60_000), false);
  assert.equal(await durableLimitHit("k", 3, 60_000), true);
  assert.equal(await durableLimitHit("other", 3, 60_000), false);
  assert.equal(tables.rate_limit_hits.filter((h) => h.key === "k").length, 3);
  tables.rate_limit_hits.forEach((h) => { h.at = Number(h.at) - 61_000; });
  assert.equal(await durableLimitHit("k", 3, 60_000), false);
});

test("a hit exactly at the window cutoff still counts; one ms older expires", async () => {
  const realNow = Date.now;
  const t0 = 1_700_000_000_000;
  try {
    Date.now = () => t0;
    assert.equal(await durableLimitHit("edge", 1, 60_000), false);
    Date.now = () => t0 + 60_000;
    assert.equal(await durableLimitHit("edge", 1, 60_000), true, "exactly at the cutoff still counts");
    Date.now = () => t0 + 60_001;
    assert.equal(await durableLimitHit("edge", 1, 60_000), false, "one ms past the cutoff expires");
  } finally {
    Date.now = realNow;
  }
});

test("an old expired row for a different key is swept, bounded to 100 per call", async () => {
  const old = Date.now() - 25 * 60 * 60 * 1000;
  tables.rate_limit_hits = [{ key: "gone-forever", at: old }];
  assert.equal(await durableLimitHit("active", 3, 60_000), false);
  assert.equal(tables.rate_limit_hits.some((h) => h.key === "gone-forever"), false);
  tables.rate_limit_hits = Array.from({ length: 150 }, (_, i) => ({ key: `old-${i}`, at: old }));
  await durableLimitHit("active2", 3, 60_000);
  assert.equal(tables.rate_limit_hits.filter((h) => String(h.key).startsWith("old-")).length, 50);
});

test("durableLimitHit fails closed on a database error", async () => {
  setServiceClientForTests({ rpc: async () => ({ data: null, error: { code: "08006", message: "down" } }) });
  await assert.rejects(durableLimitHit("k", 3, 60_000), (e: unknown) => (e as { message?: string }).message === "down");
});

test("durableLimitHit falls back to the per-process window only while the function is missing", async () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    setServiceClientForTests({ rpc: async () => ({ data: null, error: { code: "PGRST202", message: "missing" } }) });
    assert.equal(await durableLimitHit("fallback-k", 1, 60_000), false);
    assert.equal(await durableLimitHit("fallback-k", 1, 60_000), true);
  } finally {
    console.warn = warn;
  }
});

function submitReq(ip: string) {
  return new NextRequest("https://trysparkz.com/api/hypersnap/submit", {
    method: "POST",
    headers: { "content-type": "text/plain", "x-vercel-forwarded-for": ip },
    body: "x",
  });
}

test("hypersnap submit uses the durable limiter and 429s on the 21st call", async () => {
  const { POST } = await import("@/app/api/hypersnap/submit/route");
  for (let i = 0; i < 20; i++) assert.equal((await POST(submitReq("203.0.113.5"))).status, 400, "passes the limiter, then fails the content-type check");
  const res = await POST(submitReq("203.0.113.5"));
  assert.equal(res.status, 429);
  assert.equal((await POST(submitReq("198.51.100.5"))).status, 400, "another IP is unaffected");
  assert.ok(rpcCalls.length > 0 && rpcCalls.every((c) => c.name === "rate_limit_hit" && String(c.key).startsWith("hypersnap-submit:")));
  assert.equal(memoryLimitHit("hypersnap-submit:probe", 1, 1000), false, "nothing was kept in process memory for the route");
});

test("hypersnap submit answers 500 when the durable store is down", async () => {
  setServiceClientForTests({ rpc: async () => ({ data: null, error: { code: "08006", message: "down" } }) });
  const { POST } = await import("@/app/api/hypersnap/submit/route");
  const err = console.error;
  console.error = () => {};
  try {
    assert.equal((await POST(submitReq("203.0.113.5"))).status, 500);
  } finally {
    console.error = err;
  }
});

function startReq(email: string, ip: string) {
  return new NextRequest("https://trysparkz.com/api/auth/email/start", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://trysparkz.com",
      "sec-fetch-site": "same-origin",
      "x-vercel-forwarded-for": ip,
    },
    body: JSON.stringify({ email }),
  });
}

test("email start uses the durable limiter: 5 codes per address, then 429; per-IP cap trips at 30", async () => {
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  const { POST } = await import("@/app/api/auth/email/start/route");
  for (let i = 0; i < 5; i++) assert.equal((await POST(startReq("a@example.com", "203.0.113.5"))).status, 200);
  const perAddress = await POST(startReq("a@example.com", "203.0.113.5"));
  assert.equal(perAddress.status, 429, "6th code for one address");
  assert.equal((await perAddress.json()).enterCode, true, "codes already went out, so the page keeps the code box");
  assert.ok(rpcCalls.every((c) => c.name === "rate_limit_hit"));
  assert.ok(rpcCalls.some((c) => String(c.key).startsWith("email-code:")));

  // IP cap: the 6th call above was refused by the address limit after the IP limit counted it.
  let n = 6;
  for (; n < SIGN_IN_LIMIT; n++) assert.equal((await POST(startReq(`u${n}@example.com`, "203.0.113.5"))).status, 200);
  const perIp = await POST(startReq("late@example.com", "203.0.113.5"));
  assert.equal(perIp.status, 429, "31st call from one IP");
  assert.equal((await perIp.json()).enterCode, undefined, "no code was sent for this address");
  assert.equal((await POST(startReq("late@example.com", "198.51.100.5"))).status, 200, "another IP is unaffected");
  assert.equal(memoryLimitHit("email-start-ip:probe", 1, 1000), false);
});

test("email start answers 500 when the durable store is down", async () => {
  setServiceClientForTests({ rpc: async () => ({ data: null, error: { code: "08006", message: "down" } }) });
  const { POST } = await import("@/app/api/auth/email/start/route");
  const err = console.error;
  console.error = () => {};
  try {
    assert.equal((await POST(startReq("a@example.com", "203.0.113.5"))).status, 500);
  } finally {
    console.error = err;
  }
});

test("emailCodeStart says to keep the code entry only when the server does", async () => {
  const { emailCodeStart } = await import("@/lib/auth-session-client");
  const answer = (body: unknown) => {
    globalThis.fetch = (async () => new Response(JSON.stringify(body))) as typeof fetch;
    return emailCodeStart("a@example.com");
  };
  assert.deepEqual(await answer({ ok: true }), { error: null, enterCode: true });
  assert.deepEqual(await answer({ ok: false, error: "Too many codes", enterCode: true }), { error: "Too many codes", enterCode: true });
  assert.deepEqual(await answer({ ok: false, error: "Too many attempts" }), { error: "Too many attempts", enterCode: false });
});
