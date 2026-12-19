import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { ADMIN_TOKEN_HEADER } from "@/lib/auth";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

// Who may light and change Sparks, against an in-memory database (src/lib/db/fake-client.ts).
// Review of #418: with both requireHearthOwner calls removed the suite still passed, so the
// auth had no test. These fail when either call is removed.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const AGENT = "test-only-agent-token-0123456789"; // throwaway
const OWNER = 5000;
const STRANGER = 6000;
const ADMIN = 19640; // in ADMIN_FIDS (src/lib/admin-identities.ts)
const HEARTH = "11111111-1111-4111-8111-111111111111";
const OTHER_HEARTH = "22222222-2222-4222-8222-222222222222";
const SPARK = "33333333-3333-4333-8333-333333333333";

let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  process.env.SPARKZ_AGENT_TOKEN = AGENT;
  delete process.env.FIREBASE_PROJECT_ID;
  delete process.env.FIREBASE_CLIENT_EMAIL;
  delete process.env.FIREBASE_PRIVATE_KEY;
  tables = {
    hearths: [
      { id: HEARTH, slug: "zoostr", name: "Zoostr", owner_fid: OWNER },
      { id: OTHER_HEARTH, slug: "other", owner_fid: STRANGER },
    ],
    sparks: [
      { id: SPARK, hearth_id: HEARTH, kind: "moment", title: "Live one", status: "live", created_at: "2026-11-19T10:00:00Z" },
      { id: crypto.randomUUID(), hearth_id: HEARTH, kind: "event", title: "Planned one", status: "planned", created_at: "2026-11-19T11:00:00Z" },
      { id: crypto.randomUUID(), hearth_id: HEARTH, kind: "bounty", title: "Cancelled one", status: "cancelled", created_at: "2026-11-19T12:00:00Z" },
      { id: crypto.randomUUID(), hearth_id: HEARTH, kind: "nft", title: "Ended one", status: "ended", created_at: "2026-11-19T09:00:00Z" },
    ],
  };
  setServiceClientForTests(fakeClient(tables));
});

function req(method: string, opts: { fid?: number; agent?: boolean; body?: unknown; query?: string } = {}) {
  const h = new Headers({ "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (opts.fid) h.set("cookie", `${SESSION_COOKIE}=${mintSession(opts.fid)}`);
  if (opts.agent) h.set(ADMIN_TOKEN_HEADER, AGENT);
  return new NextRequest(`https://trysparkz.com/api/sparks${opts.query ?? ""}`, {
    method,
    headers: h,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

const light = { hearth_id: HEARTH, kind: "moment", title: "Zoostr is lit", status: "live" };

test("POST: signed out is 401 and writes nothing", async () => {
  const { POST } = await import("./route");
  const res = await POST(req("POST", { body: light }));
  assert.equal(res.status, 401);
  assert.equal(tables.sparks.length, 4);
});

test("POST: a signed-in stranger is 403 and writes nothing", async () => {
  const { POST } = await import("./route");
  const res = await POST(req("POST", { fid: STRANGER, body: light }));
  assert.equal(res.status, 403);
  assert.equal(tables.sparks.length, 4);
});

test("POST: the agent token is not admin", async () => {
  const { POST } = await import("./route");
  const res = await POST(req("POST", { agent: true, body: light }));
  assert.equal(res.status, 401);
  assert.equal(tables.sparks.length, 4);
});

test("POST: the owner lights a Spark, stamped with their FID", async () => {
  const { POST } = await import("./route");
  const res = await POST(req("POST", { fid: OWNER, body: light }));
  assert.equal(res.status, 201);
  const json = await res.json();
  assert.equal(json.data.created_by_fid, OWNER);
  assert.equal(tables.sparks.length, 5);
});

test("POST: successful Spark creation notifies, and notification failure does not fail the request", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.FIREBASE_PROJECT_ID = "sparkz-test";
  process.env.FIREBASE_CLIENT_EMAIL = "push-test@example.invalid";
  process.env.FIREBASE_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  tables.push_device_tokens = [{ user_id: `fid:${OWNER}`, token: "registered-token", platform: "android" }];
  const oldFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: URL | RequestInfo) => {
    const url = String(input);
    calls.push(url);
    return url.includes("oauth2.googleapis.com")
      ? new Response(JSON.stringify({ access_token: "test-access-token" }), { status: 200 })
      : new Response("push unavailable", { status: 503 });
  }) as typeof fetch;
  try {
    const { POST } = await import("./route");
    const response = await POST(req("POST", { fid: OWNER, body: light }));
    assert.equal(response.status, 201);
    assert.ok(calls.some((url) => url.includes("oauth2.googleapis.com")), "successful insert reaches the push sender");
    assert.ok(calls.some((url) => url.includes("fcm.googleapis.com")), "push sender attempts FCM delivery");

    calls.length = 0;
    const failedClaim = await POST(req("POST", { fid: OWNER, body: { ...light, title: "" } }));
    assert.equal(failedClaim.status, 400);
    assert.equal(calls.length, 0, "a rejected claim does not attempt notification");
  } finally {
    globalThis.fetch = oldFetch;
    setServiceClientForTests(null);
  }
});

test("POST: an admin may light a Spark on any Hearth", async () => {
  const { POST } = await import("./route");
  const res = await POST(req("POST", { fid: ADMIN, body: light }));
  assert.equal(res.status, 201);
});

test("POST: a receipt link is refused (Meme Receipts are deprecated, Zaal 19 Nov 2026)", async () => {
  const { POST } = await import("./route");
  const res = await POST(req("POST", { fid: OWNER, body: { ...light, receipt_id: SPARK } }));
  assert.equal(res.status, 400);
  assert.equal(tables.sparks.length, 4);
});

test("PATCH: signed out 401, stranger 403, agent 401, owner 200", async () => {
  const { PATCH } = await import("./route");
  const body = { id: SPARK, status: "ended" };
  assert.equal((await PATCH(req("PATCH", { body }))).status, 401);
  // A guest gets the same result for a nonexistent id; the route does not disclose
  // whether a Spark exists before checking the session.
  assert.equal(
    (await PATCH(req("PATCH", { body: { id: "44444444-4444-4444-8444-444444444444", status: "ended" } }))).status,
    401,
  );
  assert.equal((await PATCH(req("PATCH", { fid: STRANGER, body }))).status, 403);
  assert.equal((await PATCH(req("PATCH", { agent: true, body }))).status, 401);
  assert.equal(tables.sparks.find((s) => s.id === SPARK)?.status, "live");
  assert.equal((await PATCH(req("PATCH", { fid: OWNER, body }))).status, 200);
  assert.equal(tables.sparks.find((s) => s.id === SPARK)?.status, "ended");
});


test("GET: visitors see live and ended only; the owner also sees planned and cancelled", async () => {
  const { GET } = await import("./route");
  const visitor = await (await GET(req("GET", { query: "?slug=zoostr" }))).json();
  assert.deepEqual(visitor.data.map((s: { status: string }) => s.status).sort(), ["ended", "live"]);
  const stranger = await (await GET(req("GET", { fid: STRANGER, query: "?slug=zoostr" }))).json();
  assert.equal(stranger.data.length, 2);
  const owner = await (await GET(req("GET", { fid: OWNER, query: "?slug=zoostr" }))).json();
  assert.equal(owner.data.length, 4);
});

// ORD-1999: retroactive Sparks. A date in the past is accepted from the owner only, and the
// list is in date order (occurred_at), not creation order.
const PAST = "2024-03-01T12:00:00.000Z";

test("POST: the owner adds a Spark dated in the past and it is stored with that date", async () => {
  const { POST } = await import("./route");
  const res = await POST(req("POST", { fid: OWNER, body: { ...light, status: "ended", occurred_at: PAST } }));
  assert.equal(res.status, 201);
  assert.equal((await res.json()).data.occurred_at, PAST);
  assert.equal(tables.sparks.length, 5);
});

test("POST: without a date the Spark is dated now", async () => {
  const { POST } = await import("./route");
  const before = Date.now();
  const res = await POST(req("POST", { fid: OWNER, body: light }));
  const at = Date.parse((await res.json()).data.occurred_at);
  assert.ok(at >= before && at <= Date.now());
});

test("POST: a stranger cannot add a past-dated Spark (non-owner cannot create)", async () => {
  const { POST } = await import("./route");
  const res = await POST(req("POST", { fid: STRANGER, body: { ...light, status: "ended", occurred_at: PAST } }));
  assert.equal(res.status, 403);
  assert.equal(tables.sparks.length, 4);
});

test("POST: a bad date is refused", async () => {
  const { POST } = await import("./route");
  const res = await POST(req("POST", { fid: OWNER, body: { ...light, occurred_at: "last year" } }));
  assert.equal(res.status, 400);
  assert.equal(tables.sparks.length, 4);
});

test("GET: Sparks come back in occurred_at order, a retroactive one slotted by its date", async () => {
  const { POST, GET } = await import("./route");
  for (const s of tables.sparks) s.occurred_at = s.created_at;
  await POST(req("POST", { fid: OWNER, body: { ...light, title: "Old edition", status: "ended", occurred_at: "2020-01-01T12:00:00.000Z" } }));
  await POST(req("POST", { fid: OWNER, body: { ...light, title: "Mid edition", status: "ended", occurred_at: "2026-11-19T09:30:00.000Z" } }));
  const json = await (await GET(req("GET", { fid: OWNER, query: "?slug=zoostr" }))).json();
  const titles = json.data.map((s: { title: string }) => s.title);
  assert.ok(titles.indexOf("Mid edition") > titles.indexOf("Cancelled one"));
  assert.ok(titles.indexOf("Mid edition") > titles.indexOf("Live one"));
  assert.ok(titles.indexOf("Mid edition") < titles.indexOf("Ended one"));
  assert.equal(titles[titles.length - 1], "Old edition");
});
