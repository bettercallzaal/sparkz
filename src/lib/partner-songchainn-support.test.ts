import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { backerKey, handleSupport, SONGCHAINN_SUPPORT_URL } from "./partner-songchainn-support";
import { PARTNER_TOKEN_HEADER } from "./partner-songchainn";
import { SESSION_COOKIE, mintAddressSession, mintSession } from "./session";

// Throwaway test values; never real credentials.
const TOKEN = "test-only-songchainn-partner-token-0123456789abcdef";
const KEY = "test-only-session-secret-0123456789abcdef";
const WALLET = "0x736c327b72adf696ed4ec5d584dbb262aaffe639";

function post(body: unknown, cookie?: string | null, headers: Record<string, string> = {}) {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  process.env.SPARKZ_SONGCHAINN_TOKEN = TOKEN;
  const h = new Headers({ "content-type": "application/json", ...headers });
  if (cookie) h.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  return new NextRequest("https://trysparkz.com/api/partners/songchainn/support", { method: "POST", headers: h, body: JSON.stringify(body) });
}

function songchainn(status = 200, body: unknown = { ok: true, counted: true }) {
  const calls: { url: string; init: RequestInit }[] = [];
  const send = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  };
  return { send, calls };
}

test("a signed-in backer's song backing reaches SONGCHAINN with the partner token", async () => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  const sc = songchainn();
  const res = await handleSupport(post({ kind: "song", id: "56" }, mintSession(19640)), sc.send);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, data: { counted: true, backerIds: ["fid:19640"] } });
  assert.equal(sc.calls.length, 1);
  assert.equal(sc.calls[0].url, SONGCHAINN_SUPPORT_URL);
  assert.equal((sc.calls[0].init.headers as Record<string, string>)[PARTNER_TOKEN_HEADER], TOKEN);
  const sent = JSON.parse(String(sc.calls[0].init.body));
  assert.equal(sent.kind, "song");
  assert.equal(sent.id, "56");
  assert.match(sent.backer_key, /^[0-9a-f]{64}$/);
  // A Farcaster session has no wallet to send, and the FID itself never leaves Sparkz.
  assert.equal(sent.wallet, undefined);
  assert.ok(!String(sc.calls[0].init.body).includes("19640"));
});

test("a wallet session sends its wallet, so one person counts once on both sites", async () => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  const sc = songchainn();
  await handleSupport(post({ kind: "artist", id: "8" }, mintAddressSession(WALLET)), sc.send);
  assert.equal(JSON.parse(String(sc.calls[0].init.body)).wallet, WALLET);
});

test("signed out is asked to sign in, and nothing is sent", async () => {
  const sc = songchainn();
  const res = await handleSupport(post({ kind: "song", id: "56" }), sc.send);
  assert.equal(res.status, 401);
  assert.equal(sc.calls.length, 0);
});

test("the identity comes from the session, never the body", async () => {
  const sc = songchainn();
  const res = await handleSupport(post({ kind: "song", id: "56", backer_key: "f".repeat(64), wallet: WALLET }), sc.send);
  assert.equal(res.status, 400);
  assert.equal(sc.calls.length, 0);
});

test("a bad id or kind is refused before anything is sent", async () => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  const sc = songchainn();
  for (const body of [{ kind: "song", id: "../x" }, { kind: "hearth", id: "1" }, { kind: "song" }, null]) {
    const res = await handleSupport(post(body, mintSession(1)), sc.send);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  assert.equal(sc.calls.length, 0);
});

test("a cross-site request is refused", async () => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  const sc = songchainn();
  const res = await handleSupport(post({ kind: "song", id: "56" }, mintSession(1), { origin: "https://evil.example" }), sc.send);
  assert.equal(res.status, 403);
  assert.equal(sc.calls.length, 0);
});

test("a failure on SONGCHAINN's side is an error, never a quiet success", async () => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  const down = await handleSupport(post({ kind: "song", id: "56" }, mintSession(1)), songchainn(500, { ok: false }).send);
  assert.equal(down.status, 500);
  const gone = await handleSupport(post({ kind: "song", id: "56" }, mintSession(1)), songchainn(404, { ok: false, error: "No such song." }).send);
  assert.equal(gone.status, 404);
});

test("the backer key is stable per person, different per person, and needs the salt", () => {
  const a = backerKey({ fid: 1, address: null }, "salt");
  assert.equal(a, backerKey({ fid: 1, address: null }, "salt"));
  assert.notEqual(a, backerKey({ fid: 2, address: null }, "salt"));
  assert.notEqual(a, backerKey({ fid: 1, address: null }, "other-salt"));
  assert.equal(backerKey(null, "salt"), null);
  assert.throws(() => backerKey({ fid: 1, address: null }, undefined));
});
