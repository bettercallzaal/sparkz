import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintAccountSession, mintSession } from "@/lib/session";
import { resetMemoryLimits } from "@/lib/memory-limit";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { fakeClientWithAccountDelete } from "@/lib/db/fake-account-delete";

// ORD-1176: one person under several sign-ins, reserved nicknames, and the site running
// before migration 0038.
const ACCOUNT = "44444444-4444-4444-8444-444444444444";
const WALLET = "0x" + "ab".repeat(20);
const THEM = "0x" + "cd".repeat(20);
const ME = 7000;
const HEARTH = "11111111-1111-4111-8111-111111111111";
const SOMEONE = 8000;

let tables: FakeTables;
let nodeDown = false;
let namesFail = false;
const realFetch = globalThis.fetch;

beforeEach(() => {
  resetMemoryLimits();
  process.env.SPARKZ_SESSION_SECRET = "test-only-session-secret-0123456789abcdef";
  process.env.HYPERSNAP_FALLBACK_URL = "off";
  nodeDown = false;
  namesFail = false;
  tables = {
    accounts: [{ id: ACCOUNT }],
    account_identities: [],
    hearths: [{ id: HEARTH, slug: "h", name: "H", created_at: "2026-01-01T00:00:00Z", owner_fid: 1 }],
    hearth_backers: [{ id: "b1", hearth_id: HEARTH, backer_id: `fid:${ME}`, kind: "boost", created_at: "2026-01-02T00:00:00Z" }],
    meme_receipts: [],
    profiles: [],
    wallet_visibility: [],
    backer_privacy: [],
    user_blocks: [],
    follows: [],
    content_reports: [],
    team_signups: [],
    sparks: [],
  };
  setServiceClientForTests(fakeClient(tables));
  // userNameProofByName knows two names; userDataByFid knows mine.
  globalThis.fetch = (async (input: string | URL | Request) => {
    if (nodeDown) throw new Error("node down");
    const u = new URL(String(input instanceof Request ? input.url : input));
    const name = u.searchParams.get("name");
    let body: unknown = { messages: [] };
    if (u.pathname.endsWith("/v1/userNameProofByName")) {
      if (namesFail) return new Response("oops", { status: 500 });
      const fid = ["alice", "bill0", "b0b", "d1ll", "g1ass", "sillinesssilly"].includes(name ?? "") ? SOMEONE : name === "my-name" ? ME : null;
      if (fid === null) return new Response('{"error_detail":"status: NotFound"}', { status: 400 });
      body = { fid };
    } else if (u.pathname.endsWith("/v1/userDataByFid") && Number(u.searchParams.get("fid")) === ME) {
      body = { messages: [{ data: { type: "MESSAGE_TYPE_USER_DATA_ADD", userDataBody: { type: "USER_DATA_TYPE_USERNAME", value: "my-name" } } }] };
    }
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  setServiceClientForTests(null);
});

function req(cookie: string | null, method = "GET", body?: unknown, path = "profile/privacy") {
  const headers = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (cookie) headers.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  return new NextRequest(`https://trysparkz.com/api/${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const account = (fid: number | null = null, address: string | null = null) =>
  mintAccountSession({ accountId: ACCOUNT, fid, address })!;
const link = (provider: string, subject: string) => tables.account_identities.push({ account_id: ACCOUNT, provider, subject });

async function feedLabel(cookie: string | null = null): Promise<string> {
  const { GET } = await import("@/app/api/activity/route");
  const { data } = await (await GET(req(cookie, "GET", undefined, "activity"))).json();
  assert.equal(JSON.stringify(data).includes(String(ME)), false);
  return data.events.find((e: { kind: string }) => e.kind === "boost").label;
}

test("settings saved before linking Farcaster still read, save and cover the older backing", async () => {
  const { GET, PUT } = await import("./route");
  assert.equal((await PUT(req(account(), "PUT", { nickname: "Zed" }))).status, 200);
  link("farcaster", String(ME));
  const read = (await (await GET(req(account(ME)))).json()).data;
  assert.equal(read.nickname, "Zed");
  // A Farcaster sign-in alone is the same person.
  assert.equal((await (await GET(req(mintSession(ME)!))).json()).data.nickname, "Zed");
  assert.equal(await feedLabel(), "Zed backed H");
  assert.equal((await PUT(req(account(ME), "PUT", { nickname: "Zed" }))).status, 200);
  assert.equal(tables.profiles.filter((r) => r.nickname === "Zed").length, 1);
  assert.equal((await PUT(req(account(ME), "PUT", { visibility: "private" }))).status, 200);
  assert.equal(await feedLabel(), "@my-name backed H"); // Private hides the nickname only
  assert.deepEqual(
    tables.profiles.map((r) => r.visibility),
    tables.profiles.map(() => "private"),
  );
});

test("Private saved under one sign-in covers a backing under another", async () => {
  link("farcaster", String(ME));
  tables.profiles.push(
    { person_id: `fid:${ME}`, nickname: "Zed", visibility: "public" },
    { person_id: `acct:${ACCOUNT}`, nickname: null, visibility: "private" },
  );
  assert.equal(await feedLabel(), "@my-name backed H");
});

test("feed: a block on any of the viewer's ids hides the nickname", async () => {
  link("wallet", WALLET);
  tables.hearth_backers[0].backer_id = THEM;
  tables.profiles.push({ person_id: THEM, nickname: "Zed", visibility: "public" });
  assert.equal(await feedLabel(account()), "Zed backed H");
  tables.user_blocks.push({ id: "k1", blocker_id: THEM, blocked_id: WALLET });
  assert.equal(await feedLabel(account()), "a supporter backed H");
});

test("a nickname cannot copy a site label, an ENS name or someone else's Farcaster username", async () => {
  const { PUT } = await import("./route");
  for (const nickname of ["a supporter", "A.Supporter", "user 5", "Farcaster fid 1", "Sparkz", "Sparkz team"]) {
    assert.equal((await PUT(req(mintSession(ME)!, "PUT", { nickname }))).status, 400, nickname);
  }
  for (const nickname of ["a supp0rter", "a supporter.", "supporters", "user l0", "Farcaster fid l", "F1D 1", "5parkz", "S p a r k z", "Hearth owner", "A."]) {
    assert.equal((await PUT(req(mintSession(ME)!, "PUT", { nickname }))).status, 400, nickname);
  }
  const copies = ["vitalik.eth.", "vitalik eth", "vitalik. eth", "vitalik.eth-", "al ice", "a l i c e", "alice.", "alice_", "alice-", "a.lice", "al1ce", "aIice", "BillO", "allce", "Bob", "dill", "Glass", "si11inesssilly", "vitalik.e.th", "vitalik.et h", "Vitalik E T H"];
  for (const nickname of ["vitalik.eth", "Alice", ...copies]) {
    assert.equal((await PUT(req(mintSession(ME)!, "PUT", { nickname }))).status, 409, nickname);
  }
  assert.deepEqual(tables.profiles, []);
  assert.equal((await PUT(req(mintSession(ME)!, "PUT", { nickname: "my-name" }))).status, 200);
  assert.equal((await PUT(req(mintSession(ME)!, "PUT", { nickname: "Kenneth Beth" }))).status, 200);
});

test("a person can try only so many nicknames in ten minutes; other settings still save", async () => {
  const { PUT } = await import("./route");
  const go = async (body: unknown) => (await PUT(req(mintSession(ME)!, "PUT", body))).status;
  for (let i = 0; i < 30; i++) assert.equal(await go({ nickname: `Person ${i}` }), 200);
  assert.equal(await go({ nickname: "One More" }), 429);
  assert.equal(await go({ visibility: "private" }), 200);
  assert.equal(await go({ nickname: null }), 200);
});

test("rewriting, replacing or clearing the nickname from another sign-in never brings the older one back, even when a write fails", async () => {
  link("farcaster", String(ME));
  link("wallet", WALLET);
  const { PUT } = await import("./route");
  const kept: Record<string, unknown[]> = { Newname: [WALLET, "Newname"], Third: [`fid:${ME}`, "Third"], none: [] };
  for (const nickname of ["Newname", "Third", null]) for (const failAt of [1, 2, 0]) {
    tables.profiles.splice(0, tables.profiles.length,
      { person_id: `fid:${ME}`, nickname: "OldName", nickname_key: "oldname", visibility: "public", updated_at: "2026-01-01T00:00:00Z" },
      { person_id: WALLET, nickname: "NewName", nickname_key: "newname", visibility: "public", updated_at: "2026-05-01T00:00:00Z" });
    const base = fakeClient(tables);
    let writes = 0;
    setServiceClientForTests({
      ...base,
      from(t: string) {
        const q = base.from(t);
        const update = q.update.bind(q);
        q.update = (row: Record<string, unknown>) => {
          const u = update(row);
          if (t === "profiles" && ++writes === failAt) u.then = (yes, no) => Promise.resolve({ data: null, error: { message: "boom", code: "XX000" } }).then(yes, no);
          return u;
        };
        return q;
      },
    });
    const res = await PUT(req(mintSession(ME)!, "PUT", { nickname }));
    assert.equal(res.status, failAt ? 500 : 200);
    // The key is unique in the database, so the rewrite has to land on the row that has it.
    if (!failAt) assert.deepEqual(tables.profiles.filter((r) => r.nickname).flatMap((r) => [r.person_id, r.nickname]), kept[nickname ?? "none"]);
    assert.doesNotMatch(String(await feedLabel()), /old/i, `${nickname}, write ${failAt}`);
  }
});

test("a username lookup that fails is not read as a free name, even while the node is up", async () => {
  namesFail = true;
  const { PUT } = await import("./route");
  assert.equal((await PUT(req(account(), "PUT", { nickname: "alice" }))).status, 503);
  assert.deepEqual(tables.profiles, []);
});

test("changing only the visibility keeps the current nickname and drops the older one for good", async () => {
  link("farcaster", String(ME));
  link("wallet", WALLET);
  const older = { person_id: `fid:${ME}`, nickname: "OldName", nickname_key: "oldname", visibility: "public", updated_at: "2026-01-01T00:00:00Z" };
  const newer = { person_id: WALLET, nickname: "NewName", nickname_key: "newname", visibility: "public", updated_at: "2026-05-01T00:00:00Z" };
  const { PUT } = await import("./route");
  for (const rows of [[older, newer], [newer, older]]) {
    tables.profiles.splice(0, tables.profiles.length, ...rows.map((r) => ({ ...r })));
    for (const visibility of ["friends", "public"]) {
      const res = await PUT(req(account(ME, WALLET), "PUT", { visibility }));
      assert.equal((await res.json()).data.nickname, "NewName");
    }
    assert.equal(await feedLabel(), "NewName backed H");
    assert.deepEqual(tables.profiles.filter((r) => r.nickname || r.nickname_key).map((r) => r.nickname), ["NewName"]);
  }
});

test("a wallet linked through another sign-in is listed and can be closed", async () => {
  link("farcaster", String(ME));
  link("wallet", WALLET);
  tables.wallet_visibility.push({ person_id: WALLET, address: WALLET, visibility: "public" });
  const { GET, PUT } = await import("./route");
  const cookie = mintSession(ME)!;
  assert.deepEqual((await (await GET(req(cookie))).json()).data.wallets, [{ address: WALLET, visibility: "public" }]);
  const res = await PUT(req(cookie, "PUT", { wallets: [{ address: WALLET, visibility: "private" }] }));
  assert.equal(res.status, 200);
  assert.deepEqual([...new Set(tables.wallet_visibility.map((r) => r.visibility))], ["private"]);
  assert.equal((await PUT(req(cookie, "PUT", { wallets: [{ address: THEM, visibility: "public" }] }))).status, 400);
});

test("with no node answering, a name that could be a username is not saved", async () => {
  nodeDown = true;
  const { PUT } = await import("./route");
  assert.equal((await PUT(req(account(), "PUT", { nickname: "alice" }))).status, 503);
  assert.deepEqual(tables.profiles, []);
});

test("when the Farcaster wallets cannot be read, no wallet is proven", async () => {
  nodeDown = true;
  const { GET, PUT } = await import("./route");
  const { ownedWallets } = await import("@/lib/profile-privacy-server");
  assert.equal(await ownedWallets({ fid: ME, address: WALLET } as never, []), null);
  assert.equal((await (await GET(req(account(ME, WALLET)))).json()).data.wallets, null);
  const res = await PUT(req(account(ME, WALLET), "PUT", { wallets: [{ address: WALLET, visibility: "public" }] }));
  assert.equal(res.status, 503);
  assert.deepEqual(tables.wallet_visibility, []);
});

test("privacy answers are never cached", async () => {
  const { GET, PUT } = await import("./route");
  for (const res of [await GET(req(null)), await GET(req(account())), await PUT(req(account(), "PUT", { nope: 1 }))]) {
    assert.equal(res.headers.get("cache-control"), "private, no-store");
  }
});

// The two tables of migration 0038 do not exist yet: every call on them answers as PostgREST does.
function without0038() {
  const base = fakeClientWithAccountDelete(tables);
  const missing: Record<string, unknown> = {
    then: (done: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { code: "PGRST205" } }).then(done),
  };
  for (const m of ["select", "insert", "update", "delete", "eq", "in", "ilike", "limit", "maybeSingle", "single"]) {
    missing[m] = () => missing;
  }
  setServiceClientForTests({
    ...base,
    from: (t: string) => (t === "profiles" || t === "wallet_visibility" ? (missing as never) : base.from(t)),
  });
}

test("before 0038: the feed, owner views and account delete work, and settings say not ready", async () => {
  without0038();
  tables.hearths[0].owner_fid = SOMEONE;
  assert.equal((await feedLabel()).endsWith("backed H"), true);
  const owner = mintSession(SOMEONE)!;
  const activity = await import("@/app/api/me/activity/route");
  assert.equal((await activity.GET(req(owner, "GET", undefined, "me/activity"))).status, 200);
  const backers = await import("@/app/api/capsules/backers-owner/route");
  const list = await backers.GET(req(owner, "GET", undefined, `capsules/backers-owner?hearth_id=${HEARTH}`));
  assert.equal(list.status, 200);
  const { GET, PUT } = await import("./route");
  assert.equal((await GET(req(account()))).status, 503);
  assert.equal((await PUT(req(account(), "PUT", { visibility: "private" }))).status, 503);
  const del = await import("@/app/api/account/delete/route");
  assert.equal((await del.POST(req(account(ME), "POST", { confirm: "delete" }, "account/delete"))).status, 200);
  assert.deepEqual(tables.accounts, []);
});
