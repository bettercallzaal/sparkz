import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintAddressSession, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { GET } from "./backers-owner/route";

// The owner's Backers view names backers (a linked Farcaster sign-in included), so it must
// refuse everyone but the Hearth's owner or an admin before it reads a single backer.

const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const HEARTH = "11111111-2222-4333-8444-555555555555";
const OWNER_FID = 501;
const OWNER_WALLET = "0x" + "ab".repeat(20);
const STRANGER_FID = 4242;
const ADMIN_FID = 19640; // lib/admin-identities.ts
const BACKER_WALLET = "0x" + "11".repeat(20);
const ACCOUNT = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
let backerReads = 0;
let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  process.env.HYPERSNAP_NODE_URL = "http://127.0.0.1:9"; // no node: names fall back to the FID label
  process.env.HYPERSNAP_FALLBACK_URL = "off"; // and no second node either (lib/hypersnap.ts fallbackUrl)
  backerReads = 0;
  tables = {
    hearths: [{ id: HEARTH, slug: "h", owner_fid: OWNER_FID, owner_wallet: OWNER_WALLET }],
    hearth_backers: [
      { id: "r1", hearth_id: HEARTH, backer_id: BACKER_WALLET, kind: "boost", created_at: "2026-12-02" },
      { id: "r2", hearth_id: HEARTH, backer_id: "0x" + "22".repeat(20), kind: "boost", created_at: "2026-12-01" },
    ],
    account_identities: [
      { account_id: ACCOUNT, provider: "wallet", subject: BACKER_WALLET },
      { account_id: ACCOUNT, provider: "farcaster", subject: "777" },
    ],
  };
  const base = fakeClient(tables);
  setServiceClientForTests({
    from(table: string) {
      if (table !== "hearths") backerReads += 1;
      return base.from(table);
    },
  } as unknown as typeof base);
});
afterEach(() => {
  setServiceClientForTests(null);
  delete process.env.SPARKZ_SESSION_SECRET;
  delete process.env.HYPERSNAP_NODE_URL;
  delete process.env.HYPERSNAP_FALLBACK_URL;
});

function req(session: string | null, hearth = HEARTH) {
  const headers = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (session) headers.set("cookie", `${SESSION_COOKIE}=${session}`);
  return new NextRequest(`https://trysparkz.com/api/capsules/backers-owner?hearth_id=${hearth}`, { headers });
}

test("backers-owner: signed out is 401 and reads no backer", async () => {
  const r = await GET(req(null));
  assert.equal(r.status, 401);
  assert.equal(backerReads, 0);
});

test("backers-owner: someone else's session is 403 and reads no backer", async () => {
  assert.equal((await GET(req(mintSession(STRANGER_FID)))).status, 403);
  assert.equal((await GET(req(mintAddressSession("0x" + "cd".repeat(20))))).status, 403);
  assert.equal(backerReads, 0);
});

test("backers-owner: a bad or unknown hearth_id never reaches the backers", async () => {
  assert.equal((await GET(req(mintSession(OWNER_FID), "nope"))).status, 400);
  assert.equal((await GET(req(mintSession(OWNER_FID), "99999999-2222-4333-8444-555555555555"))).status, 404);
  assert.equal(backerReads, 0);
});

test("backers-owner: the owner (FID or wallet) sees backers, a linked Farcaster sign-in named", async () => {
  for (const s of [mintSession(OWNER_FID), mintAddressSession(OWNER_WALLET)]) {
    const r = await GET(req(s));
    assert.equal(r.status, 200);
    const body = (await r.json()).data as { backers: { id: string; who: string }[] };
    assert.deepEqual(body.backers.map((b) => [b.id, b.who]), [["r1", "Farcaster fid 777"], ["r2", "a supporter"]]);
  }
});

test("backers-owner: an admin who does not own the Hearth still gets in", async () => {
  assert.equal((await GET(req(mintSession(ADMIN_FID)))).status, 200);
});

test("backers-owner: the owner is the viewer, so a block hides a nickname and Friends only shows it to a friend", async () => {
  const backer = "0x" + "22".repeat(20);
  const me = `fid:${OWNER_FID}`;
  const whoIs = async () => {
    const r = await GET(req(mintSession(OWNER_FID)));
    assert.equal(r.status, 200);
    const body = (await r.json()).data as { backers: { id: string; who: string }[] };
    return body.backers.find((b) => b.id === "r2")?.who;
  };
  tables.profiles = [{ person_id: backer, nickname: "Zed", visibility: "public" }];
  tables.user_blocks = [];
  tables.follows = [];
  assert.equal(await whoIs(), "Zed");
  tables.user_blocks.push({ id: "b1", blocker_id: backer, blocked_id: me });
  assert.equal(await whoIs(), "a supporter");

  tables.user_blocks.length = 0;
  tables.profiles[0].visibility = "friends";
  assert.equal(await whoIs(), "a supporter");
  tables.follows.push({ follower_id: me, followee_id: backer }, { follower_id: backer, followee_id: me });
  assert.equal(await whoIs(), "Zed");
});
