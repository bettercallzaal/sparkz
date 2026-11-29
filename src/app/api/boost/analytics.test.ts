import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { setServerSendForTests } from "@/lib/analytics-server";

// The back event from POST /api/boost (ORD-1045 item 3): sent only for a stored boost,
// only with the flag on, and never with the backer's FID, cookie or IP.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const ADMIN = 19640; // in ADMIN_FIDS: exempt from the per-IP limit, which the fake client cannot count
const HEARTH = "11111111-1111-4111-8111-111111111111";

let tables: FakeTables;
let sent: { name: string; props: Record<string, string>; userAgent: string }[];

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = { hearths: [{ id: HEARTH, slug: "h", name: "H" }], hearth_backers: [] };
  setServiceClientForTests(fakeClient(tables));
  sent = [];
  setServerSendForTests(async (name, props, userAgent) => {
    sent.push({ name, props, userAgent });
  });
});

afterEach(() => {
  delete process.env.NEXT_PUBLIC_SPARKZ_ANALYTICS;
  setServerSendForTests(null);
});

function req(extra: Record<string, string> = {}) {
  const h = new Headers({
    "content-type": "application/json",
    origin: "https://trysparkz.com",
    "sec-fetch-site": "same-origin",
    "user-agent": "Mozilla/5.0 Safari",
    "x-forwarded-for": "203.0.113.7",
    ...extra,
  });
  h.set("cookie", `${SESSION_COOKIE}=${mintSession(ADMIN)}`);
  return new NextRequest("https://trysparkz.com/api/boost", {
    method: "POST",
    headers: h,
    body: JSON.stringify({ hearth_id: HEARTH, fc_username: "someone" }),
  });
}

test("flag off: a stored boost sends nothing", async () => {
  const { POST } = await import("./route");
  const res = await POST(req());
  assert.equal(res.status, 201);
  assert.equal(sent.length, 0);
});

test("flag on: a stored boost sends one back event with no personal field", async () => {
  process.env.NEXT_PUBLIC_SPARKZ_ANALYTICS = "1";
  const { POST } = await import("./route");
  const res = await POST(req());
  assert.equal(res.status, 201);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].name, "back");
  assert.deepEqual(sent[0].props, {});
  const out = JSON.stringify(sent[0]);
  for (const v of [String(ADMIN), "203.0.113.7", "someone", SESSION_COOKIE, HEARTH]) {
    assert.equal(out.includes(v), false, `leaked ${v}`);
  }
});

test("flag on: a deduped boost sends nothing", async () => {
  process.env.NEXT_PUBLIC_SPARKZ_ANALYTICS = "1";
  const { POST } = await import("./route");
  assert.equal((await POST(req())).status, 201);
  assert.equal((await POST(req())).status, 200);
  assert.equal(sent.length, 1);
});

test("flag on: Do Not Track, Global Privacy Control and the iPhone app send nothing", async () => {
  process.env.NEXT_PUBLIC_SPARKZ_ANALYTICS = "1";
  const { POST } = await import("./route");
  const optOuts: Record<string, string>[] = [{ dnt: "1" }, { "sec-gpc": "1" }, { "user-agent": "Mozilla/5.0 SparkzApp" }];
  for (const extra of optOuts) {
    tables.hearth_backers = [];
    assert.equal((await POST(req(extra))).status, 201);
  }
  assert.equal(sent.length, 0);
});
