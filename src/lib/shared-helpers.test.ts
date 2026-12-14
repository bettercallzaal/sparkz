import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { safeEqual } from "./safe-equal";
import { api, apiResult, ApiError } from "./api-client";
import { uniqueSlug } from "./slug-server";
import { fakeClient } from "./db/fake-client";
import { stripUrl as crashStrip } from "./crash";
import { stripUrl } from "./analytics";

// The shared pieces that replaced copies (PR 566). Each keeps the behaviour of the copies.

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function replyWith(status: number, body: string) {
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return calls;
}

test("safeEqual: equal only for the same string, any length", () => {
  assert.equal(safeEqual("s3cret-token", "s3cret-token"), true);
  assert.equal(safeEqual("s3cret-token", "s3cret-tokem"), false);
  assert.equal(safeEqual("short", "longer-one"), false);
  assert.equal(safeEqual("", ""), true);
});

test("api: GET without a body, POST JSON with one, data on ok", async () => {
  const calls = replyWith(200, JSON.stringify({ ok: true, data: { n: 1 } }));
  assert.deepEqual(await api<{ n: number }>("/api/x"), { n: 1 });
  assert.equal(calls[0].init, undefined);
  await api("/api/x", { a: 1 });
  assert.equal(calls[1].init?.method, "POST");
  assert.equal(calls[1].init?.body, JSON.stringify({ a: 1 }));
});

test("api: a refusal throws ApiError with the server's status and message", async () => {
  replyWith(403, JSON.stringify({ ok: false, error: "Admins only" }));
  await assert.rejects(api("/api/admin/x"), (e: unknown) => e instanceof ApiError && e.status === 403 && e.message === "Admins only");
});

test("api: a non-JSON reply is a failed request, not a crash", async () => {
  replyWith(502, "<html>bad gateway</html>");
  await assert.rejects(api("/api/x"), (e: unknown) => e instanceof ApiError && e.status === 502 && e.message === "request failed");
  replyWith(502, "<html>bad gateway</html>");
  assert.deepEqual(await apiResult("/api/x"), { ok: false, status: 502, data: undefined, error: undefined });
});

test("apiResult: hands back the outcome instead of throwing", async () => {
  replyWith(409, JSON.stringify({ ok: false, error: "taken" }));
  assert.deepEqual(await apiResult("/api/x", {}), { ok: false, status: 409, data: undefined, error: "taken" });
});

test("uniqueSlug: first free of base, base-2, base-3", async () => {
  const db = fakeClient({ hearths: [{ id: "1", slug: "zao" }, { id: "2", slug: "zao-2" }] });
  assert.equal(await uniqueSlug(db as never, "fresh"), "fresh");
  assert.equal(await uniqueSlug(db as never, "zao"), "zao-3");
});

test("uniqueSlug: a failed read throws, never passes as free", async () => {
  const broken = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "down" } }) }) }) }) };
  await assert.rejects(uniqueSlug(broken as never, "zao"));
});

test("crash.ts re-exports the one stripUrl", () => {
  assert.equal(crashStrip, stripUrl);
  assert.equal(stripUrl("https://trysparkz.com/c/zao?ref=x#top"), "https://trysparkz.com/c/zao");
});
