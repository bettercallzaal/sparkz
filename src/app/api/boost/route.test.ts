import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintAccountSession, mintAddressSession, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

// Boosting needs sign-in (Zaal, ORD-465): a signed-out boost is refused and no typed
// name or email is ever stored as a backer.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const ADMIN = 19640; // in ADMIN_FIDS: exempt from the per-IP limit, which the fake client cannot count
const HEARTH = "11111111-1111-4111-8111-111111111111";

let tables: FakeTables;

function boostTestClient(testTables: FakeTables) {
  const client = fakeClient(testTables);
  return {
    ...client,
    from(table: string) {
      const query = client.from(table);
      const wrapped: typeof query = new Proxy(query, {
        get(target, property) {
          if (property === "gte" || property === "filter") return () => wrapped;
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

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = { hearths: [{ id: HEARTH, slug: "h", name: "H", owner_fid: 42, owner_wallet: null }], hearth_backers: [], user_blocks: [] };
  setServiceClientForTests(boostTestClient(tables));
});

function req(body: unknown, fid?: number) {
  const h = new Headers({ "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (fid) h.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest("https://trysparkz.com/api/boost", { method: "POST", headers: h, body: JSON.stringify(body) });
}

test("signed out with a typed email is 401 and stores nothing", async () => {
  const { POST } = await import("./route");
  const res = await POST(req({ hearth_id: HEARTH, backer: "someone@example.com" }));
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error, "Sign in to boost");
  assert.equal(tables.hearth_backers.length, 0);
});

test("signed out with a typed name is 401 and stores nothing", async () => {
  const { POST } = await import("./route");
  const res = await POST(req({ hearth_id: HEARTH, backer: "a fan" }));
  assert.equal(res.status, 401);
  assert.equal(tables.hearth_backers.length, 0);
});

test("signed in: the session FID is the backer, and a typed backer in the body is ignored", async () => {
  const { POST } = await import("./route");
  const res = await POST(req({ hearth_id: HEARTH, backer: "someone@example.com" }, ADMIN));
  assert.equal(res.status, 201);
  assert.deepEqual(tables.hearth_backers.map((b) => b.backer_id), [`fid:${ADMIN}`]);
});

test("pending and rejected Hearths cannot be boosted by strangers, owners, or admins", async () => {
  const { POST } = await import("./route");
  tables.hearths[0].owner_fid = 42;
  const statuses: Array<{ review: string; caller: string; status: number }> = [];
  for (const review of ["pending", "rejected"]) {
    tables.hearths[0].metadata = { review };
    for (const [caller, fid] of [["stranger", 7], ["owner", 42], ["admin", ADMIN]] as const) {
      const res = await POST(req({ hearth_id: HEARTH }, fid));
      statuses.push({ review, caller, status: res.status });
    }
  }
  assert.deepEqual(statuses, statuses.map(({ review, caller }) => ({ review, caller, status: 400 })));
  tables.hearths[0].metadata = { review: "approved" };
  const res = await POST(req({ hearth_id: HEARTH }, 7));
  assert.equal(res.status, 201);
  assert.equal(tables.hearth_backers.length, 1);
});

test("a Hearth owner block hides the Hearth from FID, wallet, and account identities", async () => {
  const { POST } = await import("./route");
  const address = `0x${"b".repeat(40)}`;
  const accountId = "22222222-2222-4222-8222-222222222222";
  tables.user_blocks = [
    { blocker_id: "fid:42", blocked_id: "fid:7" },
    { blocker_id: "fid:42", blocked_id: address },
    { blocker_id: "fid:42", blocked_id: `acct:${accountId}` },
  ];
  const sessionCookies = [
    mintSession(7),
    mintAddressSession(address),
    mintAccountSession({ accountId, fid: null, address: null }),
  ];
  const responses: Array<{ status: number; body: unknown }> = [];
  for (const cookie of sessionCookies) {
    const headers = new Headers({ "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin", cookie: `${SESSION_COOKIE}=${cookie}` });
    const res = await POST(new NextRequest("https://trysparkz.com/api/boost", { method: "POST", headers, body: JSON.stringify({ hearth_id: HEARTH }) }));
    responses.push({ status: res.status, body: await res.json() });
  }
  assert.deepEqual(responses, Array(3).fill({ status: 400, body: { ok: false, error: "hearth not found" } }));
  assert.equal(tables.hearth_backers.length, 0);
});
