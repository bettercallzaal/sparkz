import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession, mintAddressSession, mintAccountSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { setFakeMaxRows, type FakeTables } from "@/lib/db/fake-client";
import { fakeClientWithAccountDelete } from "@/lib/db/fake-account-delete";

// In-app account deletion (App Store guideline 5.1.1(v)), against an in-memory database.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const ME = 7000;
const OTHER = 8000;
const THIRD = 9000;
const WALLET = "0x" + "ab".repeat(20);
const ACCOUNT = "44444444-4444-4444-8444-444444444444";
// ME's own Farcaster record on the Hypersnap node (stubbed fetch below): its username and
// the primary address it set. team_signups has no fid, so the delete matches through the
// primary address (never the free-text handle).
const MY_USERNAME = "me-name";
const MY_PRIMARY = "0x" + "cd".repeat(20);
const AWAKE = "11111111-1111-4111-8111-111111111111";
const ASLEEP = "22222222-2222-4222-8222-222222222222";
const THEIRS = "33333333-3333-4333-8333-333333333333";

const ROWS = 6; // hearth_backers rows in the fixture
const PERSONAL = ["ip_hash", "owner_email", "email", "fid", "username", "fc_username", "wallet"];

let tables: FakeTables;
const realFetch = globalThis.fetch;
let nodeDown = false;

afterEach(() => {
  globalThis.fetch = realFetch;
  setFakeMaxRows(null);
  nodeDown = false;
});

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = {
    hearths: [
      { id: AWAKE, slug: "mine-awake", name: "Mine awake", status: "spark", owner_fid: OTHER },
      { id: ASLEEP, slug: "mine-asleep", name: "Mine asleep", status: "dormant", owner_fid: ME, metadata: { owner_email: "me@x.y", ip_hash: "hh", review: "approved", farcaster: { username: "mine" } } },
      { id: THEIRS, slug: "theirs", name: "Theirs", status: "spark", owner_fid: OTHER },
    ],
    hearth_backers: [
      { id: "b1", hearth_id: THEIRS, backer_kind: "user", backer_id: `fid:${ME}`, kind: "boost", metadata: { pledge: true, ip_hash: "h1", fid: ME, fc_username: "me" } },
      { id: "b2", hearth_id: THEIRS, backer_id: `fid:${OTHER}`, kind: "boost" },
      { id: "b3", hearth_id: THEIRS, backer_kind: "user", backer_id: WALLET, kind: "boost", metadata: { pledge: true, ip_hash: "h3" } },
      { id: "b4", hearth_id: THEIRS, backer_kind: "user", backer_id: `fid:${THIRD}`, kind: "boost", metadata: { pledge: true } },
      // Paid and on-chain rows: the Hearth's money record.
      { id: "p1", hearth_id: THEIRS, backer_kind: "fid", backer_id: `fid:${ME}`, kind: "backing", amount_or_qty: 25, unit: "USD", provider: "ledger", provider_ref: "inv-1", chain: null, metadata: { ip_hash: "h", email: "a@b.c", tier: "gold" } },
      { id: "p2", hearth_id: THEIRS, backer_kind: "wallet", backer_id: WALLET, kind: "collectable", amount_or_qty: 1, unit: "ZAO", provider: "clanker", provider_ref: "0x" + "ef".repeat(32), chain: "base", metadata: { fid: ME, edition: 3 } },
    ],
    team_signups: [
      { id: "t1", hearth_id: THEIRS, wallet: WALLET, name: "x" },
      // Someone typed ME's handle (in another case) with their own wallet: not ME's row.
      // ME's own row is the one with its primary address.
      { id: "t2", hearth_id: THEIRS, wallet: "0x" + "11".repeat(20), name: "me", handle: "Me-Name" },
      { id: "t3", hearth_id: AWAKE, wallet: MY_PRIMARY, name: "me", handle: null },
      // Someone else, whose handle only starts like ME's.
      { id: "t4", hearth_id: THEIRS, wallet: "0x" + "22".repeat(20), name: "them", handle: "me-name-2" },
    ],
    sparks: [
      { id: "s1", hearth_id: THEIRS, created_by_fid: ME, title: "lit by me" },
      { id: "s2", hearth_id: THEIRS, created_by_fid: OTHER, title: "lit by them" },
    ],
    content_reports: [
      { id: "r1", reporter_id: `fid:${ME}`, target_type: "hearth", target_id: THEIRS, hearth_id: THEIRS },
      { id: "r2", reporter_id: `fid:${OTHER}`, target_type: "hearth", target_id: THEIRS, hearth_id: THEIRS },
      { id: "r3", reporter_id: WALLET, target_type: "hearth", target_id: THEIRS, hearth_id: THEIRS },
    ],
    user_blocks: [
      { id: "k1", blocker_id: `fid:${ME}`, blocked_id: `fid:${OTHER}` },
      { id: "k2", blocker_id: `fid:${OTHER}`, blocked_id: `fid:${ME}` },
      { id: "k3", blocker_id: WALLET, blocked_id: `fid:${OTHER}` },
    ],
    follows: [
      { follower_id: `fid:${ME}`, followee_id: `fid:${OTHER}` },
      { follower_id: `fid:${OTHER}`, followee_id: `fid:${ME}` },
      { follower_id: `fid:${OTHER}`, followee_id: `fid:${THIRD}` },
    ],
    // Settings can sit under any id the person has used.
    profiles: [
      { person_id: `fid:${ME}`, nickname: "Me", visibility: "public" },
      { person_id: WALLET, nickname: "Me wallet", visibility: "friends" },
      { person_id: `acct:${ACCOUNT}`, nickname: "Me account", visibility: "private" },
      { person_id: `fid:${OTHER}`, nickname: "Them", visibility: "public" },
    ],
    wallet_visibility: [
      { person_id: `fid:${ME}`, address: MY_PRIMARY, visibility: "public" },
      { person_id: WALLET, address: WALLET, visibility: "friends" },
      { person_id: `acct:${ACCOUNT}`, address: WALLET, visibility: "private" },
      { person_id: `fid:${OTHER}`, address: MY_PRIMARY, visibility: "private" },
    ],
  };
  setServiceClientForTests(fakeClientWithAccountDelete(tables));
  globalThis.fetch = (async (input: string | URL | Request) => {
    if (nodeDown) throw new Error("node down");
    const u = new URL(String(input instanceof Request ? input.url : input));
    const fid = Number(u.searchParams.get("fid"));
    const messages =
      u.pathname.endsWith("/v1/userDataByFid") && fid === ME
        ? [
            { hash: "0x1", data: { type: "MESSAGE_TYPE_USER_DATA_ADD", fid, timestamp: 1, network: "x", userDataBody: { type: "USER_DATA_TYPE_USERNAME", value: MY_USERNAME } } },
            { hash: "0x2", data: { type: "MESSAGE_TYPE_USER_DATA_ADD", fid, timestamp: 1, network: "x", userDataBody: { type: "USER_DATA_PRIMARY_ADDRESS_ETHEREUM", value: MY_PRIMARY.toUpperCase().replace("0X", "0x") } } },
          ]
        : [];
    return new Response(JSON.stringify({ messages }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
});

function req(opts: { fid?: number; address?: string; account?: { accountId: string; fid: number | null; address: string | null }; body?: unknown; crossSite?: boolean } = {}) {
  const h = new Headers({
    "content-type": "application/json",
    origin: opts.crossSite ? "https://evil.example" : "https://trysparkz.com",
    "sec-fetch-site": opts.crossSite ? "cross-site" : "same-origin",
  });
  if (opts.fid) h.set("cookie", `${SESSION_COOKIE}=${mintSession(opts.fid)}`);
  if (opts.address) h.set("cookie", `${SESSION_COOKIE}=${mintAddressSession(opts.address)}`);
  if (opts.account) h.set("cookie", `${SESSION_COOKIE}=${mintAccountSession(opts.account)}`);
  return new NextRequest("https://trysparkz.com/api/account/delete", {
    method: "POST",
    headers: h,
    body: JSON.stringify(opts.body ?? { confirm: "delete" }),
  });
}

test("signed out is 401 and deletes nothing", async () => {
  const { POST } = await import("./route");
  const res = await POST(req());
  assert.equal(res.status, 401);
  assert.equal(tables.hearth_backers.length, ROWS);
});

test("cross-site is 403 and deletes nothing", async () => {
  const { POST } = await import("./route");
  const res = await POST(req({ fid: ME, crossSite: true }));
  assert.equal(res.status, 403);
  assert.equal(tables.hearth_backers.length, ROWS);
});

test("a body without confirm: 'delete' is 400 and deletes nothing", async () => {
  const { POST } = await import("./route");
  const res = await POST(req({ fid: ME, body: { confirm: "yes" } }));
  assert.equal(res.status, 400);
  assert.equal(tables.hearth_backers.length, ROWS);
});

test("owning an awake Hearth is 409, names it, and deletes nothing", async () => {
  tables.hearths[0].owner_fid = ME;
  const { POST } = await import("./route");
  const res = await POST(req({ fid: ME }));
  assert.equal(res.status, 409);
  const json = await res.json();
  assert.deepEqual(json.hearths, [{ slug: "mine-awake", name: "Mine awake" }]);
  assert.equal(tables.hearth_backers.length, ROWS);
  assert.equal(tables.hearths[1].owner_fid, ME);
});

test("an FID session: no backing row is deleted, its boost is anonymised, Sparks stay unlinked, asleep Hearths lose the owner", async () => {
  const { POST } = await import("./route");
  const res = await POST(req({ fid: ME }));
  assert.equal(res.status, 200);
  assert.deepEqual(tables.hearth_backers.map((b) => b.id), ["b1", "b2", "b3", "b4", "p1", "p2"]);
  const b1 = tables.hearth_backers.find((b) => b.id === "b1");
  assert.equal(b1?.backer_id, "deleted:b1");
  assert.equal(b1?.backer_kind, "user");
  assert.deepEqual(b1?.metadata, { pledge: true });
  assert.equal(tables.hearth_backers.find((b) => b.id === "b2")?.backer_id, `fid:${OTHER}`);
  assert.equal(tables.sparks.length, 2);
  assert.equal(tables.sparks.find((s) => s.id === "s1")?.created_by_fid, null);
  assert.equal(tables.sparks.find((s) => s.id === "s2")?.created_by_fid, OTHER);
  assert.equal(tables.hearths.find((h) => h.id === ASLEEP)?.owner_fid, null);
  assert.equal(tables.hearths.find((h) => h.id === THEIRS)?.owner_fid, OTHER);
  assert.match(res.headers.get("set-cookie") ?? "", new RegExp(`${SESSION_COOKIE}=;`));
});

test("a wallet session: its rows keep the wallet and lose personal metadata; team sign-ups go", async () => {
  const { POST } = await import("./route");
  const res = await POST(req({ address: WALLET }));
  assert.equal(res.status, 200);
  assert.equal(tables.hearth_backers.length, ROWS);
  const b3 = tables.hearth_backers.find((b) => b.id === "b3");
  assert.equal(b3?.backer_id, WALLET);
  assert.deepEqual(b3?.metadata, { pledge: true });
  const p2 = tables.hearth_backers.find((b) => b.id === "p2");
  assert.equal(p2?.backer_id, WALLET);
  assert.equal(p2?.backer_kind, "wallet");
  assert.deepEqual(p2?.metadata, { edition: 3 });
  assert.equal(tables.hearth_backers.find((b) => b.id === "b1")?.backer_id, `fid:${ME}`);
  assert.deepEqual(tables.team_signups.map((t) => t.id), ["t2", "t3", "t4"]);
});

test("an FID session: Hearths it opened lose the email and IP hash saved at creation; the rest of the metadata stays", async () => {
  const { POST } = await import("./route");
  const res = await POST(req({ fid: ME }));
  assert.equal(res.status, 200);
  const asleep = tables.hearths.find((h) => h.id === ASLEEP);
  assert.deepEqual(asleep?.metadata, { review: "approved", farcaster: { username: "mine" } });
});

test("an FID session (no wallet): team sign-ups on its Farcaster primary address go; a similar or equal handle on another wallet stays", async () => {
  const { POST } = await import("./route");
  const res = await POST(req({ fid: ME }));
  assert.equal(res.status, 200);
  assert.deepEqual(tables.team_signups.map((t) => t.id), ["t1", "t2", "t4"]);
  assert.equal(tables.team_signups.find((t) => t.id === "t2")?.handle, "Me-Name");
});

test("an FID session with the Farcaster node down: the rest of the delete still runs", async () => {
  nodeDown = true;
  const { POST } = await import("./route");
  const res = await POST(req({ fid: ME }));
  assert.equal(res.status, 200);
  assert.equal(tables.team_signups.length, 4);
  assert.equal(tables.hearth_backers.find((b) => b.id === "b1")?.backer_id, "deleted:b1");
});

test("an FID session: its reports and blocks go; blocks others made of it stay", async () => {
  const { POST } = await import("./route");
  const res = await POST(req({ fid: ME }));
  assert.equal(res.status, 200);
  assert.deepEqual(tables.content_reports.map((r) => r.id), ["r2", "r3"]);
  assert.deepEqual(tables.user_blocks.map((b) => b.id), ["k2", "k3"]);
});

test("an FID session: follows in both directions are removed, unrelated follows stay", async () => {
  const { POST } = await import("./route");
  const res = await POST(req({ fid: ME }));
  assert.equal(res.status, 200);
  assert.deepEqual(tables.follows, [
    { follower_id: `fid:${OTHER}`, followee_id: `fid:${THIRD}` },
  ]);
});

test("a wallet session: its reports and blocks go", async () => {
  tables.follows.push(
    { follower_id: WALLET, followee_id: `fid:${OTHER}` },
    { follower_id: `fid:${OTHER}`, followee_id: WALLET },
  );
  const { POST } = await import("./route");
  const res = await POST(req({ address: WALLET }));
  assert.equal(res.status, 200);
  assert.deepEqual(tables.content_reports.map((r) => r.id), ["r1", "r2"]);
  assert.deepEqual(tables.user_blocks.map((b) => b.id), ["k1", "k2"]);
  assert.equal(tables.follows.some((row) => row.follower_id === WALLET || row.followee_id === WALLET), false);
});

test("an account session with FID and wallet removes follows for every identity and leaves unrelated rows", async () => {
  tables.follows.push(
    { follower_id: WALLET, followee_id: `fid:${THIRD}` },
    { follower_id: `fid:${THIRD}`, followee_id: WALLET },
    { follower_id: `acct:${ACCOUNT}`, followee_id: `fid:${THIRD}` },
    { follower_id: `fid:${THIRD}`, followee_id: `acct:${ACCOUNT}` },
  );
  const { POST } = await import("./route");
  const res = await POST(req({ account: { accountId: ACCOUNT, fid: ME, address: WALLET } }));
  assert.equal(res.status, 200);
  assert.deepEqual(tables.follows, [
    { follower_id: `fid:${OTHER}`, followee_id: `fid:${THIRD}` },
  ]);
});

test("every row survives both deletions, unlinked from the account; money and on-chain columns unchanged", async () => {
  const { POST } = await import("./route");
  const before = structuredClone(tables.hearth_backers);
  assert.equal((await POST(req({ fid: ME }))).status, 200);
  assert.equal((await POST(req({ address: WALLET }))).status, 200);
  assert.equal(tables.hearth_backers.length, before.length);
  for (const was of before) {
    const now = tables.hearth_backers.find((b) => b.id === was.id);
    assert.ok(now, `row ${was.id} was deleted`);
    for (const col of ["hearth_id", "kind", "amount_or_qty", "unit", "provider", "provider_ref", "chain"]) {
      assert.equal(now[col], was[col], `${was.id}.${col} changed`);
    }
  }
  assert.equal(tables.hearth_backers.some((b) => b.backer_id === `fid:${ME}`), false);
  const p1 = tables.hearth_backers.find((b) => b.id === "p1");
  assert.equal(p1?.backer_id, "deleted:p1");
  assert.equal(p1?.backer_kind, "user");
  assert.deepEqual(p1?.metadata, { tier: "gold" });
  // The wallet stays on its rows, with nothing left that links it to the FID account.
  for (const id of ["b1", "b3", "p1", "p2"]) {
    const meta = (tables.hearth_backers.find((b) => b.id === id)?.metadata ?? {}) as Record<string, unknown>;
    for (const k of PERSONAL) assert.equal(k in meta, false, `${id}.metadata.${k} kept`);
  }
  assert.equal(tables.hearth_backers.find((b) => b.id === "p2")?.backer_id, WALLET);
});

test("two deleted accounts that boosted the same Hearth stay distinct (boost unique index, 0007)", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(req({ fid: ME }))).status, 200);
  assert.equal((await POST(req({ fid: THIRD }))).status, 200);
  const boosts = tables.hearth_backers.filter((b) => b.kind === "boost" && b.hearth_id === THEIRS);
  assert.equal(boosts.length, 4);
  assert.equal(new Set(boosts.map((b) => b.backer_id)).size, boosts.length);
});

test("every identity key of the account is covered, not only the session's", async () => {
  // A Farcaster session whose Sparkz account also has a wallet, an email and its own id.
  const LINKED = "0x" + "9a".repeat(20);
  tables.accounts = [{ id: ACCOUNT }];
  tables.account_identities = [
    { account_id: ACCOUNT, provider: "farcaster", subject: String(ME) },
    { account_id: ACCOUNT, provider: "wallet", subject: LINKED },
    { account_id: ACCOUNT, provider: "email", subject: "me@x.y" },
  ];
  tables.hearth_backers.push(
    { id: "a1", hearth_id: THEIRS, backer_kind: "user", backer_id: `acct:${ACCOUNT}`, kind: "boost", metadata: { ip_hash: "h" } },
    { id: "a2", hearth_id: THEIRS, backer_kind: "wallet", backer_id: LINKED, kind: "collectable", metadata: { email: "me@x.y", edition: 1 } },
  );
  tables.team_signups.push({ id: "t5", hearth_id: THEIRS, wallet: LINKED, name: "me" });
  tables.content_reports.push({ id: "r4", reporter_id: LINKED, target_type: "hearth", target_id: THEIRS, hearth_id: THEIRS });
  tables.user_blocks.push({ id: "k4", blocker_id: `acct:${ACCOUNT}`, blocked_id: `fid:${OTHER}` });
  tables.follows.push({ follower_id: LINKED, followee_id: `fid:${OTHER}` }, { follower_id: `fid:${OTHER}`, followee_id: `acct:${ACCOUNT}` });
  tables.hearths.push({ id: "55555555-5555-4555-8555-555555555555", slug: "linked-asleep", name: "L", status: "dormant", owner_wallet: LINKED, metadata: { owner_email: "me@x.y" } });
  const { POST } = await import("./route");
  const res = await POST(req({ fid: ME }));
  assert.equal(res.status, 200);
  assert.equal(tables.hearth_backers.find((b) => b.id === "a1")?.backer_id, "deleted:a1");
  const a2 = tables.hearth_backers.find((b) => b.id === "a2");
  assert.equal(a2?.backer_id, LINKED);
  assert.deepEqual(a2?.metadata, { edition: 1 });
  assert.equal(tables.team_signups.some((t) => t.id === "t5"), false);
  assert.equal(tables.content_reports.some((r) => r.id === "r4"), false);
  assert.equal(tables.user_blocks.some((b) => b.id === "k4"), false);
  assert.deepEqual(tables.follows, [{ follower_id: `fid:${OTHER}`, followee_id: `fid:${THIRD}` }]);
  assert.equal(tables.hearths.find((h) => h.slug === "linked-asleep")?.owner_wallet, null);
  assert.deepEqual(tables.hearths.find((h) => h.slug === "linked-asleep")?.metadata, {});
  assert.equal(tables.accounts.length, 0);
  assert.equal(tables.account_identities.length, 0);
});

test("an awake Hearth owned by a linked wallet blocks the delete and nothing is removed", async () => {
  const LINKED = "0x" + "9a".repeat(20);
  tables.accounts = [{ id: ACCOUNT }];
  tables.account_identities = [
    { account_id: ACCOUNT, provider: "farcaster", subject: String(ME) },
    { account_id: ACCOUNT, provider: "wallet", subject: LINKED },
  ];
  tables.hearths.push({ id: "66666666-6666-4666-8666-666666666667", slug: "linked-awake", name: "LA", status: "spark", owner_wallet: LINKED });
  const { POST } = await import("./route");
  assert.equal((await POST(req({ fid: ME }))).status, 409);
  assert.equal(tables.accounts.length, 1);
  assert.equal(tables.follows.length, 3);
});

// A client that fails the first delete (or update) on one table, then behaves.
function failingOnce(table: string, op: "delete" | "update") {
  const base = fakeClientWithAccountDelete(tables) as unknown as { from: (t: string) => Record<string, unknown> };
  let armed = true;
  return {
    ...base,
    from(t: string) {
      const q = base.from(t) as Record<string, (...a: unknown[]) => Record<string, unknown>>;
      if (t !== table) return q;
      const orig = q[op].bind(q);
      q[op] = (...a: unknown[]) => {
        const r = orig(...a);
        if (armed) {
          armed = false;
          r.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
            Promise.resolve({ data: null, error: { message: "boom" } }).then(ok, fail);
        }
        return r;
      };
      return q;
    },
  };
}

test("a retry after a failure part way completes the delete", async () => {
  tables.accounts = [{ id: ACCOUNT }];
  tables.account_identities = [
    { account_id: ACCOUNT, provider: "farcaster", subject: String(ME) },
    { account_id: ACCOUNT, provider: "email", subject: "me@x.y" },
  ];
  setServiceClientForTests(failingOnce("follows", "delete"));
  const { POST } = await import("./route");
  assert.equal((await POST(req({ fid: ME }))).status, 500);
  // Part way: the account is still there to be found, and the session is not cleared.
  assert.equal(tables.accounts.length, 1);
  assert.equal((await POST(req({ fid: ME }))).status, 200);
  assert.equal(tables.accounts.length, 0);
  assert.equal(tables.account_identities.length, 0);
  assert.equal(tables.hearth_backers.find((b) => b.id === "b1")?.backer_id, "deleted:b1");
  assert.deepEqual(tables.follows, [{ follower_id: `fid:${OTHER}`, followee_id: `fid:${THIRD}` }]);
  assert.equal(tables.hearths.find((h) => h.id === ASLEEP)?.owner_fid, null);
});

test("a retry after the account row failed to delete leaves no orphan account", async () => {
  tables.accounts = [{ id: ACCOUNT }];
  tables.account_identities = [
    { account_id: ACCOUNT, provider: "farcaster", subject: String(ME) },
    { account_id: ACCOUNT, provider: "email", subject: "me@x.y" },
  ];
  const base = fakeClientWithAccountDelete(tables);
  let armed = true;
  setServiceClientForTests({
    ...base,
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (!armed) return base.rpc(name, args);
      armed = false;
      return { data: null, error: { message: "boom", code: "40001" } };
    },
  });
  const { POST } = await import("./route");
  assert.equal((await POST(req({ fid: ME }))).status, 500);
  // The error is not swallowed and not taken for a missing function: nothing went.
  assert.equal(tables.accounts.length, 1);
  assert.equal(tables.account_identities.length, 2);
  assert.equal((await POST(req({ fid: ME }))).status, 200);
  assert.equal(tables.accounts.length, 0);
  assert.equal(tables.account_identities.length, 0);
});

test("more backing rows than the server returns per query: every one is anonymised (Codex, 1fee09a3)", async () => {
  // PostgREST caps each select (Supabase max-rows). Set the cap far below the row count, so
  // one unpaginated read across all identities would leave rows linked to the person.
  setFakeMaxRows(3);
  const MANY = 23;
  const pad = (i: number) => String(i).padStart(3, "0");
  for (let i = 0; i < MANY; i++) {
    tables.hearth_backers.push(
      { id: `mf${pad(i)}`, hearth_id: THEIRS, backer_kind: "user", backer_id: `fid:${ME}`, kind: "boost", metadata: { ip_hash: `f${i}` } },
      { id: `mw${pad(i)}`, hearth_id: THEIRS, backer_kind: "wallet", backer_id: WALLET, kind: "backing", amount_or_qty: i, metadata: { email: `w${i}@x.y`, tier: "t" } },
      { id: `ma${pad(i)}`, hearth_id: THEIRS, backer_kind: "user", backer_id: `acct:${ACCOUNT}`, kind: "boost", metadata: { fid: ME } },
    );
  }
  const { POST } = await import("./route");
  const res = await POST(req({ account: { accountId: ACCOUNT, fid: ME, address: WALLET } }));
  assert.equal(res.status, 200);
  setFakeMaxRows(null);
  assert.equal(tables.hearth_backers.length, ROWS + 3 * MANY, "no backing row is deleted");
  for (const b of tables.hearth_backers) {
    const id = String(b.id);
    if (id.startsWith("mf") || id.startsWith("ma")) {
      assert.equal(b.backer_id, `deleted:${id}`, `${id} is anonymised`);
    } else if (id.startsWith("mw")) {
      assert.equal(b.backer_id, WALLET, `${id} keeps the wallet`);
      assert.deepEqual(b.metadata, { tier: "t" }, `${id} loses personal metadata`);
    }
  }
  assert.equal(tables.hearth_backers.filter((b) => b.backer_id === `fid:${ME}` || b.backer_id === `acct:${ACCOUNT}`).length, 0);
});

test("the nickname and wallet choices go, under every id the person has", async () => {
  const { POST } = await import("./route");
  const res = await POST(req({ account: { accountId: ACCOUNT, fid: ME, address: WALLET } }));
  assert.equal(res.status, 200);
  assert.deepEqual(tables.profiles.map((r) => r.person_id), [`fid:${OTHER}`]);
  assert.deepEqual(tables.wallet_visibility.map((r) => r.person_id), [`fid:${OTHER}`]);
});

test("an FID session: event tickets it holds go, name included; events it set up stay without the link", async () => {
  tables.event_tickets = [
    { id: "e1", event_id: "ev", holder_id: `fid:${ME}`, door_name: "My Name" },
    { id: "e2", event_id: "ev", holder_id: `fid:${OTHER}`, door_name: "Theirs" },
  ];
  tables.hearth_events = [
    { id: "ev", hearth_id: THEIRS, created_by: `fid:${ME}`, name: "Night" },
    { id: "ev2", hearth_id: THEIRS, created_by: `fid:${OTHER}`, name: "Day" },
  ];
  const { POST } = await import("./route");
  assert.equal((await POST(req({ fid: ME }))).status, 200);
  assert.deepEqual(tables.event_tickets.map((t) => t.id), ["e2"]);
  assert.deepEqual(tables.hearth_events.map((e) => e.created_by), ["deleted", `fid:${OTHER}`]);
});

test("before migration 0036 the delete still finishes; any other ticket error stops it before the account goes", async () => {
  // The client beforeEach set, so this test keeps working when that one gains functions.
  const { getServiceClient } = await import("@/lib/supabase/server");
  const base = getServiceClient() as unknown as ReturnType<typeof import("@/lib/db/fake-client").fakeClient>;
  // `base` is read once, so each round fails only the tables it names.
  let failed: string[] = [];
  const failOnly = (broken: string[], code: string) => {
    failed = [];
    setServiceClientForTests({
      ...base,
      from(t: string) {
        const q = base.from(t);
        if (broken.includes(t)) {
          failed.push(t);
          q.then = (yes, no) => Promise.resolve({ data: null, error: { message: "no table", code } }).then(yes, no);
        }
        return q;
      },
    });
  };
  const { POST } = await import("./route");
  failOnly(["event_tickets"], "XX000");
  assert.equal((await POST(req({ fid: ME }))).status, 500);
  assert.deepEqual([...new Set(failed)], ["event_tickets"]);
  failOnly(["hearth_events"], "XX000");
  assert.equal((await POST(req({ fid: ME }))).status, 500);
  assert.deepEqual([...new Set(failed)], ["hearth_events"]);
  for (const code of ["42P01", "PGRST205"]) {
    failOnly(["event_tickets", "hearth_events"], code);
    assert.equal((await POST(req({ fid: ME }))).status, 200, code);
  }
});

test("one delete takes the tickets, the nickname and wallet choices, and the private backer setting", async () => {
  tables.event_tickets = [`fid:${ME}`, WALLET, `acct:${ACCOUNT}`, `fid:${OTHER}`].map((holder_id, i) => ({ id: `e${i}`, event_id: "ev", holder_id, door_name: "Name" }));
  tables.backer_privacy = [{ backer_id: `fid:${ME}`, private: true }, { backer_id: `fid:${OTHER}`, private: true }];
  const { POST } = await import("./route");
  assert.equal((await POST(req({ account: { accountId: ACCOUNT, fid: ME, address: WALLET } }))).status, 200);
  assert.deepEqual(tables.event_tickets.map((t) => t.holder_id), [`fid:${OTHER}`]);
  for (const t of ["profiles", "wallet_visibility"]) assert.deepEqual(tables[t].map((r) => r.person_id), [`fid:${OTHER}`], t);
  assert.deepEqual(tables.backer_privacy.map((r) => r.backer_id), [`fid:${OTHER}`]);
});
