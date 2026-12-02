import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

// ORD-1176: a Hearth owner reading their activity sees a backer's wallet only when that
// backer opened it up to them. Asserted on the raw JSON, not the UI.
const OWNER_FID = 4242;
const BACKER = "0x7234c36a71ec237c2ae7698e8916e0735001e9af";
let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = "test-only-session-secret-0123456789abcdef";
  tables = {
    hearths: [{ id: "00000000-0000-4000-8000-000000000001", slug: "h", name: "H", owner_fid: OWNER_FID }],
    hearth_backers: [{ id: "b1", hearth_id: "00000000-0000-4000-8000-000000000001", backer_id: BACKER, kind: "boost", created_at: "2026-12-02T00:00:00.000Z" }],
    follows: [],
    user_blocks: [],
    profiles: [{ person_id: BACKER, nickname: null, visibility: "friends" }],
    wallet_visibility: [{ person_id: BACKER, address: BACKER, visibility: "friends" }],
  };
  setServiceClientForTests(fakeClient(tables));
});

function req() {
  return new NextRequest("https://trysparkz.com/api/me/activity", {
    headers: { cookie: `${SESSION_COOKIE}=${mintSession(OWNER_FID)}` },
  });
}

test("a friends-only wallet is absent from a non-friend owner's response body", async () => {
  const { GET } = await import("./route");
  const raw = await (await GET(req())).text();
  assert.equal(raw.toLowerCase().includes("0x7234"), false);
  assert.equal(raw.includes("a Sparkz member"), true);
});

test("the same wallet shows once owner and backer follow each other", async () => {
  tables.follows.push(
    { follower_id: `fid:${OWNER_FID}`, followee_id: BACKER },
    { follower_id: BACKER, followee_id: `fid:${OWNER_FID}` },
  );
  const { GET } = await import("./route");
  const raw = await (await GET(req())).text();
  assert.equal(raw.includes("0x7234...e9af"), true);
});
