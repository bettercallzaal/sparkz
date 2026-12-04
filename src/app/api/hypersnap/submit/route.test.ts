import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

// POST /api/hypersnap/submit relays a signed message to the node. It must refuse a
// cross-site POST before the relay fetch, and still relay a same-origin one.

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function post(headers: Record<string, string>, ip: string) {
  return new NextRequest("https://trysparkz.com/api/hypersnap/submit", {
    method: "POST",
    headers: new Headers({ "content-type": "application/octet-stream", "x-forwarded-for": ip, ...headers }),
    body: new Uint8Array([1, 2, 3]),
  });
}

function stubFetch() {
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return new Response(JSON.stringify({ hash: "0xabc" }), { status: 200 });
  }) as typeof fetch;
  return calls;
}

test("a cross-site POST gets 403 and the node is never called", async () => {
  const calls = stubFetch();
  const { POST } = await import("./route");
  const variants: Record<string, string>[] = [{ origin: "https://evil.example" }, { "sec-fetch-site": "cross-site" }];
  for (const [i, headers] of variants.entries()) {
    const res = await POST(post(headers, `10.0.0.${i + 1}`));
    assert.equal(res.status, 403, JSON.stringify(headers));
    assert.deepEqual(await res.json(), { ok: false, error: "Cross-site request refused" });
  }
  assert.equal(calls.length, 0);
});

test("a same-origin POST is relayed to the node", async () => {
  const calls = stubFetch();
  const { POST } = await import("./route");
  const res = await POST(post({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" }, "10.0.1.1"));
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /\/v1\/submitMessage$/);
});

test("a POST with no Origin (not a browser page) is relayed", async () => {
  const calls = stubFetch();
  const { POST } = await import("./route");
  const res = await POST(post({}, "10.0.2.1"));
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
});
