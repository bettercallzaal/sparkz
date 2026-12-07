import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintAddressSession, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

const KEY = "test-only-session-secret-0123456789abcdef";
const WALLET = "0xabcdef0123456789abcdef0123456789abcdef01";
const FID = 501;
const OTHER = 777;
let tables: FakeTables;
let reads = 0;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = {
    hearth_backers: [
      { hearth_id: "wallet-hearth", backer_id: WALLET, kind: "boost", created_at: "2026-11-10" },
      { hearth_id: "fid-hearth", backer_id: `fid:${FID}`, kind: "backing", created_at: "2026-11-11" },
      { hearth_id: "other-hearth", backer_id: `fid:${OTHER}`, kind: "boost", created_at: "2026-11-12" },
    ],
    hearths: [
      { id: "wallet-hearth", slug: "wallet", name: "Wallet Hearth", type: "oss", status: "spark", owner_fid: null, owner_wallet: null },
      { id: "fid-hearth", slug: "fid", name: "FID Hearth", type: "oss", status: "spark", owner_fid: null, owner_wallet: null },
      { id: "other-hearth", slug: "other", name: "Other Hearth", type: "oss", status: "spark", owner_fid: null, owner_wallet: null },
    ],
    user_blocks: [],
  };
  reads = 0;
  const base = fakeClient(tables);
  setServiceClientForTests({
    from(table: string) {
      reads += 1;
      return base.from(table);
    },
  } as unknown as typeof base);
});

function req(session?: string) {
  const headers = new Headers();
  if (session) headers.set("cookie", `${SESSION_COOKIE}=${session}`);
  return new NextRequest("https://trysparkz.com/api/me/backings", { headers });
}

test("wallet-only session gets only that wallet's backings", async () => {
  const { GET } = await import("./backings/route");
  const res = await GET(req(mintAddressSession(WALLET) ?? undefined));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.data.map((row: { slug: string }) => row.slug), ["wallet"]);
});

test("FID session still gets its own backings and not another caller's", async () => {
  const { GET } = await import("./backings/route");
  const res = await GET(req(mintSession(FID) ?? undefined));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.data.map((row: { slug: string }) => row.slug), ["fid"]);
});

test("signed out is 401 before any data access", async () => {
  const { GET } = await import("./backings/route");
  const res = await GET(req());
  assert.equal(res.status, 401);
  assert.equal(reads, 0);
});
