import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { resetMemoryLimits } from "@/lib/memory-limit";
import { CANONICAL_URL } from "@/lib/origin";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient } from "@/lib/db/fake-client";

// The request URL and the allowed Origin are the same site, so the positive case
// below is a true same-origin request.
const REQUEST_URL = `${CANONICAL_URL}/api/hypersnap/submit`;

const realFetch = globalThis.fetch;
let calls: string[];

beforeEach(() => {
  resetMemoryLimits();
  setServiceClientForTests(fakeClient({}));
  calls = [];
  globalThis.fetch = (async (input: unknown) => {
    calls.push(String(input));
    return new Response(JSON.stringify({ hash: "0xabc" }), { status: 200 });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  setServiceClientForTests(null);
});

function post(extra: Record<string, string>) {
  const headers = new Headers({
    "content-type": "application/octet-stream",
    "x-forwarded-for": "203.0.113.7",
    ...extra,
  });
  return new NextRequest(REQUEST_URL, {
    method: "POST",
    headers,
    body: new Uint8Array([1, 2, 3]),
  });
}

test("a foreign Origin is refused with 403 and nothing reaches the node", async () => {
  const { POST } = await import("./route");
  const res = await POST(post({ origin: "https://evil.example" }));
  assert.equal(res.status, 403);
  assert.equal(calls.length, 0);
});

test("Sec-Fetch-Site: cross-site with no Origin is refused with 403 and nothing reaches the node", async () => {
  const { POST } = await import("./route");
  const res = await POST(post({ "sec-fetch-site": "cross-site" }));
  assert.equal(res.status, 403);
  assert.equal(calls.length, 0);
});

test("a request from our own origin still reaches the node", async () => {
  const { POST } = await import("./route");
  const req = post({ origin: new URL(REQUEST_URL).origin, "sec-fetch-site": "same-origin" });
  assert.equal(req.headers.get("origin"), req.nextUrl.origin);
  const res = await POST(req);
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /\/v1\/submitMessage$/);
});
