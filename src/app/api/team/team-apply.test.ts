import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintAccountSession, mintAddressSession, mintSession } from "@/lib/session";
import { joinTeamSchema } from "@/lib/validation/schemas";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

// Zaal, 2026-11-19: Hearth creation stays allowlist-only, but people can apply to the
// Sparkz team. Applications are team_signups rows with source "apply".
const base = { slug: "sparkz", name: "Ada", wallet: "0x" + "a".repeat(40) };
const HEARTH = "11111111-1111-4111-8111-111111111111";
const KEY = "test-only-session-secret-0123456789abcdef";
const ADMIN = 19640;
let tables: FakeTables;

function teamTestClient(testTables: FakeTables) {
  const client = fakeClient(testTables);
  return {
    ...client,
    from(table: string) {
      const query = client.from(table);
      const wrapped: typeof query = new Proxy(query, {
        get(target, property) {
          if (property === "gte") return () => wrapped;
          const value = Reflect.get(target, property, target);
          if (typeof value !== "function") return value;
          return (...args: unknown[]) => {
            const result = Reflect.apply(value, target, args);
            return result === target ? wrapped : result;
          };
        },
      });
      return wrapped;
    },
  } as ReturnType<typeof fakeClient>;
}

test("the team schema takes source apply and zao, and nothing else", () => {
  assert.equal(joinTeamSchema.safeParse({ ...base, source: "apply" }).success, true);
  assert.equal(joinTeamSchema.safeParse({ ...base, source: "zao" }).success, true);
  assert.equal(joinTeamSchema.safeParse(base).success, true);
  assert.equal(joinTeamSchema.safeParse({ ...base, source: "admin" }).success, false);
});

test("reading the team list needs an admin; signed out gets 401 before any database call", async () => {
  const { GET } = await import("./route");
  const res = await GET(new NextRequest("https://trysparkz.com/api/team?source=apply"));
  assert.equal(res.status, 401);
});

test("pending and rejected Hearths cannot be joined by strangers, owners, or admins", async () => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = {
    hearths: [{ id: HEARTH, slug: "sparkz", metadata: { review: "pending" }, owner_fid: 42, owner_wallet: null }],
    team_signups: [],
  };
  setServiceClientForTests(teamTestClient(tables));
  const { POST } = await import("./route");
  const request = (fid?: number) => {
    const headers = new Headers({ "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
    if (fid) headers.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
    return new NextRequest("https://trysparkz.com/api/team", { method: "POST", headers, body: JSON.stringify(base) });
  };
  const statuses: Array<{ review: string; caller: string; status: number }> = [];
  for (const review of ["pending", "rejected"]) {
    tables.hearths[0].metadata = { review };
    for (const [caller, fid] of [["stranger", 7], ["owner", 42], ["admin", ADMIN]] as const) {
      const res = await POST(request(fid));
      statuses.push({ review, caller, status: res.status });
    }
  }
  assert.deepEqual(statuses, statuses.map(({ review, caller }) => ({ review, caller, status: 400 })));
  tables.hearths[0].metadata = { review: "approved" };
  const res = await POST(request());
  assert.equal(res.status, 201);
  assert.equal(tables.team_signups.length, 1);
});

test("a Hearth owner block hides the Hearth from FID, wallet, and account identities", async () => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  const address = `0x${"b".repeat(40)}`;
  const accountId = "22222222-2222-4222-8222-222222222222";
  tables = {
    hearths: [{ id: HEARTH, slug: "sparkz", metadata: { review: "approved" }, owner_fid: 42, owner_wallet: null }],
    team_signups: [],
    user_blocks: [
      { blocker_id: "fid:42", blocked_id: "fid:7" },
      { blocker_id: "fid:42", blocked_id: address },
      { blocker_id: "fid:42", blocked_id: `acct:${accountId}` },
    ],
  };
  setServiceClientForTests(teamTestClient(tables));
  const { POST } = await import("./route");
  const sessionCookies = [
    mintSession(7),
    mintAddressSession(address),
    mintAccountSession({ accountId, fid: null, address: null }),
  ];
  const responses: Array<{ status: number; body: unknown }> = [];
  for (const cookie of sessionCookies) {
    const headers = new Headers({ "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin", cookie: `${SESSION_COOKIE}=${cookie}` });
    const res = await POST(new NextRequest("https://trysparkz.com/api/team", { method: "POST", headers, body: JSON.stringify(base) }));
    responses.push({ status: res.status, body: await res.json() });
  }
  assert.deepEqual(responses, Array(3).fill({ status: 400, body: { ok: false, error: "No Spark with that slug." } }));
  assert.equal(tables.team_signups.length, 0);
});

test("a signed-out caller cannot join with a wallet blocked by the Hearth owner", async () => {
  const blockedWallet = `0x${"c".repeat(40)}`;
  tables = {
    hearths: [{ id: HEARTH, slug: "sparkz", metadata: { review: "approved" }, owner_fid: 42, owner_wallet: null }],
    team_signups: [],
    user_blocks: [{ blocker_id: "fid:42", blocked_id: blockedWallet }],
  };
  setServiceClientForTests(teamTestClient(tables));
  const { POST } = await import("./route");
  const headers = new Headers({ "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  const res = await POST(new NextRequest("https://trysparkz.com/api/team", {
    method: "POST", headers, body: JSON.stringify({ ...base, wallet: blockedWallet }),
  }));
  assert.deepEqual([res.status, await res.json()], [400, { ok: false, error: "No Spark with that slug." }]);
  assert.equal(tables.team_signups.length, 0);
});

test("a signed-in caller cannot join with a wallet blocked by the Hearth owner", async () => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  const blockedWallet = `0x${"c".repeat(40)}`;
  tables = {
    hearths: [{ id: HEARTH, slug: "sparkz", metadata: { review: "approved" }, owner_fid: 42, owner_wallet: null }],
    team_signups: [],
    user_blocks: [{ blocker_id: "fid:42", blocked_id: blockedWallet }],
  };
  setServiceClientForTests(teamTestClient(tables));
  const { POST } = await import("./route");
  const headers = new Headers({
    "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin",
    cookie: `${SESSION_COOKIE}=${mintSession(7)}`,
  });
  const res = await POST(new NextRequest("https://trysparkz.com/api/team", {
    method: "POST", headers, body: JSON.stringify({ ...base, wallet: blockedWallet }),
  }));
  assert.deepEqual([res.status, await res.json()], [400, { ok: false, error: "No Spark with that slug." }]);
  assert.equal(tables.team_signups.length, 0);
});

test("a wallet not blocked by the Hearth owner can join", async () => {
  const allowedWallet = `0x${"d".repeat(40)}`;
  tables = {
    hearths: [{ id: HEARTH, slug: "sparkz", metadata: { review: "approved" }, owner_fid: 42, owner_wallet: null }],
    team_signups: [],
    user_blocks: [{ blocker_id: "fid:42", blocked_id: `0x${"c".repeat(40)}` }],
  };
  setServiceClientForTests(teamTestClient(tables));
  const { POST } = await import("./route");
  const headers = new Headers({ "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  const res = await POST(new NextRequest("https://trysparkz.com/api/team", {
    method: "POST", headers, body: JSON.stringify({ ...base, wallet: allowedWallet }),
  }));
  assert.equal(res.status, 201);
  assert.equal(tables.team_signups.length, 1);
  assert.equal(tables.team_signups[0].wallet, allowedWallet);
});
