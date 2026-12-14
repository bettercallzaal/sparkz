import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { resetMemoryLimits } from "@/lib/memory-limit";
import { WAITLIST_PER_IP_LIMIT, WAITLIST_SITE_LIMIT } from "@/lib/rate-limit";

let tables: FakeTables;

beforeEach(() => {
  resetMemoryLimits();
  tables = { waitlist: [] };
  setServiceClientForTests(fakeClient(tables));
});
afterEach(() => setServiceClientForTests(null));

function installRpcErrorClient(code: string) {
  const client = fakeClient(tables);
  setServiceClientForTests({
    ...client,
    rpc: async () => ({ data: null, error: { code, message: "simulated database error" } }),
  });
}

function post(email: string, ip = "203.0.113.7") {
  const headers = new Headers({
    "content-type": "application/json",
    origin: "https://trysparkz.com",
    "sec-fetch-site": "same-origin",
    "x-vercel-forwarded-for": ip,
    "x-forwarded-for": ip,
  });
  return new NextRequest("https://trysparkz.com/api/waitlist", { method: "POST", headers, body: JSON.stringify({ email }) });
}

test("a normal join goes through", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(post("a@example.com"))).status, 201);
  assert.equal(tables.waitlist.length, 1);
});

test("one address is capped per hour; another address still joins", async () => {
  const { POST } = await import("./route");
  for (let i = 0; i < WAITLIST_PER_IP_LIMIT; i++) assert.equal((await POST(post(`u${i}@example.com`))).status, 201);
  assert.equal((await POST(post("over@example.com"))).status, 429);
  assert.equal((await POST(post("other@example.com", "198.51.100.9"))).status, 201);
});

test("past the site-wide ceiling, joins pause for everyone and nothing is written", async () => {
  const now = new Date().toISOString();
  for (let i = 0; i < WAITLIST_SITE_LIMIT; i++) tables.waitlist.push({ id: `w${i}`, email: `old${i}@example.com`, created_at: now });
  const { POST } = await import("./route");
  assert.equal((await POST(post("new@example.com", "192.0.2.44"))).status, 429);
  assert.equal(tables.waitlist.length, WAITLIST_SITE_LIMIT);
});

test("rows older than the window do not count toward the ceiling", async () => {
  const old = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  for (let i = 0; i < WAITLIST_SITE_LIMIT; i++) tables.waitlist.push({ id: `w${i}`, email: `old${i}@example.com`, created_at: old });
  const { POST } = await import("./route");
  assert.equal((await POST(post("new@example.com", "192.0.2.45"))).status, 201);
});

test("concurrent joins cannot exceed the site-wide ceiling", async () => {
  const { POST } = await import("./route");
  const results = await Promise.all(
    Array.from({ length: WAITLIST_SITE_LIMIT + 10 }, (_, i) =>
      POST(post(`parallel${i}@example.com`, `198.51.100.${i + 1}`)),
    ),
  );
  assert.equal(results.filter((res) => res.status === 201).length, WAITLIST_SITE_LIMIT);
  assert.equal(tables.waitlist.length, WAITLIST_SITE_LIMIT);
});

test("the per-address cap survives a fresh module instance", async () => {
  const { POST } = await import("./route");
  for (let i = 0; i < WAITLIST_PER_IP_LIMIT; i++) {
    assert.equal((await POST(post(`instance${i}@example.com`, "192.0.2.77"))).status, 201);
  }
  resetMemoryLimits(); // Simulate a second Vercel instance with an empty process-local map.
  assert.equal((await POST(post("instance-over@example.com", "192.0.2.77"))).status, 429);
});

test("an unavailable limiter function falls back to a legacy insert", async () => {
  installRpcErrorClient("PGRST202");
  const { POST } = await import("./route");
  assert.equal((await POST(post("fallback@example.com"))).status, 201);
  assert.equal(tables.waitlist.length, 1);
  assert.equal(tables.waitlist[0].email, "fallback@example.com");
  assert.equal(tables.waitlist[0].ip_hash, undefined);
});

test("undefined-function database codes both use the temporary fallback", async () => {
  const { POST } = await import("./route");
  for (const [i, code] of ["PGRST202", "42883"].entries()) {
    installRpcErrorClient(code);
    assert.equal((await POST(post(`fallback-${i}@example.com`, `192.0.2.${80 + i}`))).status, 201);
  }
});

test("the temporary fallback still enforces address and site ceilings", async () => {
  installRpcErrorClient("PGRST202");
  const { POST } = await import("./route");
  for (let i = 0; i < WAITLIST_PER_IP_LIMIT; i++) {
    assert.equal((await POST(post(`fallback-cap-${i}@example.com`))).status, 201);
  }
  assert.equal((await POST(post("fallback-cap-over@example.com"))).status, 429);

  resetMemoryLimits();
  tables.waitlist.length = 0;
  const now = new Date().toISOString();
  for (let i = 0; i < WAITLIST_SITE_LIMIT; i++) {
    tables.waitlist.push({ id: `fallback-site-${i}`, email: `old-${i}@example.com`, created_at: now });
  }
  assert.equal((await POST(post("fallback-site-over@example.com", "198.51.100.9"))).status, 429);
  assert.equal(tables.waitlist.length, WAITLIST_SITE_LIMIT);
});

test("other limiter database errors remain server errors", async () => {
  installRpcErrorClient("08006");
  const { POST } = await import("./route");
  assert.equal((await POST(post("db-error@example.com"))).status, 500);
  assert.equal(tables.waitlist.length, 0);
});
