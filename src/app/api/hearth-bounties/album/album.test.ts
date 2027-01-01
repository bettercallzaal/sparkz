import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const OWNER = 5000;
const STRANGER = 6000;
const HEARTH = "11111111-1111-4111-8111-111111111111";
const OTHER_HEARTH = "22222222-2222-4222-8222-222222222222";
const HASH = "0x" + "ab".repeat(32);

let tables: FakeTables;
let poidhCalls: { url: string; body: unknown }[];
const realFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = realFetch;
});

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = {
    hearths: [{ id: HEARTH, slug: "zoostr", owner_fid: OWNER }, { id: OTHER_HEARTH, slug: "other", owner_fid: STRANGER }],
    hearth_bounties: [{ id: "b1", hearth_id: HEARTH, bounty_id: "582", tx_hash: HASH }],
  };
  setServiceClientForTests(fakeClient(tables));
  poidhCalls = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    poidhCalls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
    const data = url.includes("isNewlyCreated") ? { id: 1568 } : { bountyId: 1568, chainId: 8453, album: "wethemmedia" };
    return new Response(JSON.stringify({ result: { data: { json: data } } }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
});

function post(opts: { fid?: number; body?: unknown; crossSite?: boolean } = {}) {
  const h = new Headers({
    "content-type": "application/json",
    origin: opts.crossSite ? "https://evil.example" : "https://trysparkz.com",
    "sec-fetch-site": opts.crossSite ? "cross-site" : "same-origin",
  });
  if (opts.fid) h.set("cookie", `${SESSION_COOKIE}=${mintSession(opts.fid)}`);
  return new NextRequest("https://trysparkz.com/api/hearth-bounties/album", {
    method: "POST", headers: h, body: JSON.stringify(opts.body ?? { hearth_id: HEARTH, tx_hash: HASH, album: "wethemmedia" }),
  });
}

test("signed out is 401, a non-owner is 403, and poidh is never called", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(post())).status, 401);
  assert.equal((await POST(post({ fid: STRANGER }))).status, 403);
  assert.equal(poidhCalls.length, 0);
});

test("a cross-site request is refused before anything else", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(post({ fid: OWNER, crossSite: true }))).status, 403);
  assert.equal(poidhCalls.length, 0);
});

test("a bad album name is 400", async () => {
  const { POST } = await import("./route");
  const res = await POST(post({ fid: OWNER, body: { hearth_id: HEARTH, tx_hash: HASH, album: "We Them Media!" } }));
  assert.equal(res.status, 400);
  assert.equal(poidhCalls.length, 0);
});

test("a bounty that is not linked to this Hearth is 400: an owner cannot file someone else's", async () => {
  const { POST } = await import("./route");
  const unknown = await POST(post({ fid: OWNER, body: { hearth_id: HEARTH, tx_hash: "0x" + "cd".repeat(32), album: "wethemmedia" } }));
  assert.equal(unknown.status, 400);
  // STRANGER owns OTHER_HEARTH, but the bounty is linked to HEARTH.
  const wrongHearth = await POST(post({ fid: STRANGER, body: { hearth_id: OTHER_HEARTH, tx_hash: HASH, album: "wethemmedia" } }));
  assert.equal(wrongHearth.status, 400);
  assert.equal(poidhCalls.length, 0);
});

test("the owner files a linked bounty: poidh gets its own id for the saved on-chain id", async () => {
  const { POST } = await import("./route");
  const res = await POST(post({ fid: OWNER, body: { hearth_id: HEARTH, tx_hash: HASH.toUpperCase().replace("0X", "0x"), album: " WeThemMedia " } }));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.state, "set");
  assert.equal(poidhCalls.length, 2);
  assert.ok(poidhCalls[0].url.includes(encodeURIComponent('"id":582')));
  assert.deepEqual(poidhCalls[1].body, { json: { bountyId: 1568, chainId: 8453, album: "wethemmedia" } });
});
