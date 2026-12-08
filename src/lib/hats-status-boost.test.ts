import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { fakeClient } from "@/lib/db/fake-client";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { GET } from "@/app/api/hats/status/route";

// A Hearth's hat follows a boost: the status API gives the claims address to everyone (it is
// public on chain), and canMint stays false until the signed-in viewer has boosted that Hearth.

const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const HEARTH = "11111111-2222-4333-8444-555555555555";
const HATTER = "0x" + "cd".repeat(20);

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  process.env.OPTIMISM_RPC_URL = "http://127.0.0.1:9"; // nothing listens: chain reads fail fast and read as closed
});
afterEach(() => {
  setServiceClientForTests(null);
  delete process.env.SPARKZ_SESSION_SECRET;
  delete process.env.OPTIMISM_RPC_URL;
});

function db(boosters: string[]) {
  return fakeClient({
    hearths: [{ id: HEARTH, slug: "dj-zao", metadata: { hat: "226.1.1.19.2", hat_claims_hatter: HATTER } }],
    hearth_backers: boosters.map((b, i) => ({ id: `b${i}`, hearth_id: HEARTH, backer_id: b, kind: "boost" })),
  });
}

async function ask(fid: number | null) {
  const headers = new Headers();
  const c = fid === null ? null : mintSession(fid);
  if (c) headers.set("cookie", `${SESSION_COOKIE}=${c}`);
  const r = await GET(new NextRequest("https://trysparkz.com/api/hats/status?hearth=dj-zao", { headers }));
  return ((await r.json()) as { data: { boosted: boolean; claimsHatter: string | null; canMint: boolean; hat: string } }).data;
}

test("hats/status on a Hearth: the button waits for a boost; the claims address is public to all", async () => {
  setServiceClientForTests(db(["fid:7"]));
  const signedOut = await ask(null);
  assert.equal(signedOut.boosted, false);
  assert.equal(signedOut.claimsHatter, HATTER);
  assert.equal(signedOut.canMint, false);
  assert.equal(signedOut.hat, "226.1.1.19.2");

  const notBoosted = await ask(8);
  assert.equal(notBoosted.boosted, false);
  assert.equal(notBoosted.claimsHatter, HATTER);
  assert.equal(notBoosted.canMint, false);

  const boosted = await ask(7);
  assert.equal(boosted.boosted, true);
  assert.equal(boosted.claimsHatter, HATTER);
});

test("hats/status on a Hearth: a boost on another Hearth does not count", async () => {
  setServiceClientForTests(fakeClient({
    hearths: [{ id: HEARTH, slug: "dj-zao", metadata: { hat: "226.1.1.19.2", hat_claims_hatter: HATTER } }],
    hearth_backers: [{ id: "x", hearth_id: "99999999-2222-4333-8444-555555555555", backer_id: "fid:7", kind: "boost" }],
  }));
  const r = await ask(7);
  assert.equal(r.boosted, false);
  assert.equal(r.canMint, false);
});
