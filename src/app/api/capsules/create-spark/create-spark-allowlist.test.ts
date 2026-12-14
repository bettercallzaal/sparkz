import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { fakeClient } from "@/lib/db/fake-client";
import { setServiceClientForTests } from "@/lib/supabase/server";

const KEY = "test-only-session-secret-0123456789abcdef";
const tables = { hearths: [] as Record<string, unknown>[] };

function post(cookieFid?: number, review?: "pending") {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  const h = new Headers({ "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (cookieFid) h.set("cookie", `${SESSION_COOKIE}=${mintSession(cookieFid)}`);
  return new NextRequest("https://trysparkz.com/api/capsules/create-spark", {
    method: "POST",
    headers: h,
    body: JSON.stringify({ name: "Test Hearth", type: "creator", email: "someone@example.com", ...(review ? { review } : {}) }),
  });
}

afterEach(() => setServiceClientForTests(null));

test("guest create gets 401 before a database client is needed", async () => {
  const { POST } = await import("./route");
  const res = await POST(post());
  assert.equal(res.status, 401);
});

test("signed-in non-admin create is refused", async () => {
  const { POST } = await import("./route");
  const res = await POST(post(2));
  assert.equal(res.status, 403);
});

test("admin creates an approved Hearth by default and can request pending review", async () => {
  const { POST } = await import("./route");
  setServiceClientForTests(fakeClient(tables));
  const approved = await POST(post(19640));
  assert.equal(approved.status, 201);
  assert.equal((tables.hearths[0].metadata as { review: string }).review, "approved");
  const pending = await POST(post(19640, "pending"));
  assert.equal(pending.status, 201);
  assert.equal((tables.hearths[1].metadata as { review: string }).review, "pending");
});
