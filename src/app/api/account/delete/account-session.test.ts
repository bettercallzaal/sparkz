import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintAccountSession, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

// Account deletion for a person who signed in with Apple, Google, GitHub or email
// (migration 0011): the account, every way in (the stored email too), and the link from
// their boosts, reports and blocks to them all go.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const ME = "66666666-6666-4666-8666-666666666666";
const OTHER = "77777777-7777-4777-8777-777777777777";
const HEARTH = "88888888-8888-4888-8888-888888888888";

let tables: FakeTables;

function req(cookie: string | null, body: unknown = { confirm: "delete" }) {
  const h = new Headers({
    "content-type": "application/json",
    origin: "https://trysparkz.com",
    "sec-fetch-site": "same-origin",
  });
  if (cookie) h.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  return new NextRequest("https://trysparkz.com/api/account/delete", { method: "POST", headers: h, body: JSON.stringify(body) });
}

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = {
    accounts: [{ id: ME }, { id: OTHER }],
    account_identities: [
      { account_id: ME, provider: "email", subject: "me@example.com" },
      { account_id: ME, provider: "google", subject: "g-me" },
      { account_id: OTHER, provider: "github", subject: "9" },
    ],
    hearths: [{ id: HEARTH, slug: "h", name: "H", status: "spark", owner_fid: 1 }],
    hearth_backers: [
      { id: "b1", hearth_id: HEARTH, backer_kind: "user", backer_id: `acct:${ME}`, kind: "boost", metadata: { ip_hash: "h" } },
      { id: "b2", hearth_id: HEARTH, backer_kind: "user", backer_id: `acct:${OTHER}`, kind: "boost", metadata: {} },
    ],
    team_signups: [],
    content_reports: [{ id: "r1", reporter_id: `acct:${ME}`, target_type: "hearth", target_id: HEARTH, reason: "spam" }],
    user_blocks: [{ id: "k1", blocker_id: `acct:${ME}`, blocked_id: "fid:1" }],
    sparks: [],
  };
  setServiceClientForTests(fakeClient(tables));
});
afterEach(() => setServiceClientForTests(null));

test("an account session deletes its account, identities, reports and blocks, and anonymises its boosts", async () => {
  const { POST } = await import("./route");
  const res = await POST(req(mintAccountSession({ accountId: ME, fid: null, address: null })));
  assert.equal(res.status, 200);
  assert.deepEqual(tables.accounts.map((a) => a.id), [OTHER]);
  assert.deepEqual(tables.account_identities.map((r) => r.account_id), [OTHER]);
  assert.equal(tables.content_reports.length, 0);
  assert.equal(tables.user_blocks.length, 0);
  const b1 = tables.hearth_backers.find((b) => b.id === "b1");
  assert.equal(b1?.backer_id, "deleted:b1");
  assert.deepEqual(b1?.metadata, {});
  assert.equal(tables.hearth_backers.find((b) => b.id === "b2")?.backer_id, `acct:${OTHER}`);
});

test("a Farcaster session that linked an email deletes that account too", async () => {
  tables.account_identities.push({ account_id: ME, provider: "farcaster", subject: "4321" });
  const { POST } = await import("./route");
  const res = await POST(req(mintSession(4321)));
  assert.equal(res.status, 200);
  assert.deepEqual(tables.account_identities.map((r) => r.account_id), [OTHER]);
});

test("still refuses with no session", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(req(null))).status, 401);
  assert.equal(tables.accounts.length, 2);
});

test("delete removes backer_privacy rows for every linked id and anonymises those boosts", async () => {
  const wallet = "0x" + "ab".repeat(20);
  tables.account_identities.push(
    { account_id: ME, provider: "farcaster", subject: "4321" },
    { account_id: ME, provider: "wallet", subject: wallet },
  );
  tables.hearth_backers.push({ id: "b3", hearth_id: HEARTH, backer_kind: "fid", backer_id: "fid:4321", kind: "boost", metadata: {} });
  tables.backer_privacy = [
    { backer_id: `acct:${ME}`, private: true, public_number: 3 },
    { backer_id: "fid:4321", private: true, public_number: 3 },
    { backer_id: wallet, private: true, public_number: 3 },
    { backer_id: `acct:${OTHER}`, private: true, public_number: 4 },
  ];
  const { POST } = await import("./route");
  // The session carries only the account id: the other two are found through the account.
  const res = await POST(req(mintAccountSession({ accountId: ME, fid: null, address: null })));
  assert.equal(res.status, 200);
  assert.deepEqual(tables.backer_privacy.map((r) => r.backer_id), [`acct:${OTHER}`]);
  assert.equal(tables.hearth_backers.find((b) => b.id === "b3")?.backer_id, "deleted:b3");
});
