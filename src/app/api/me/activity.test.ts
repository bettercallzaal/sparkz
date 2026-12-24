import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintAddressSession, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

const KEY = "test-only-session-secret-0123456789abcdef";
const WALLET = "0xabcdef0123456789abcdef0123456789abcdef01";
const FID = 501;
let reads = 0;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  const tables: FakeTables = {
    hearths: [
      { id: "wallet-hearth", slug: "wallet", name: "Wallet Hearth", owner_fid: null, owner_wallet: WALLET },
      { id: "fid-hearth", slug: "fid", name: "FID Hearth", owner_fid: FID, owner_wallet: null },
      { id: "other-hearth", slug: "other", name: "Other Hearth", owner_fid: 777, owner_wallet: null },
    ],
    hearth_backers: [
      { id: "wallet-row", hearth_id: "wallet-hearth", backer_id: "0x1111111111111111111111111111111111111111", kind: "boost", created_at: "2026-11-10" },
      { id: "fid-row", hearth_id: "fid-hearth", backer_id: "fid:42", kind: "backing", created_at: "2026-11-11" },
    ],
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
  return new NextRequest("https://trysparkz.com/api/me/activity", { headers });
}

test("wallet-only session can read activity scoped to its own Hearths", async () => {
  const { GET } = await import("./activity/route");
  const res = await GET(req(mintAddressSession(WALLET) ?? undefined));
  assert.equal(res.status, 200);
  const rows = (await res.json()).data as { id: string; hearth: { slug: string } }[];
  assert.deepEqual(rows.map((row) => [row.id, row.hearth.slug]), [["wallet-row", "wallet"]]);
  // hearths, hearth_backers, account_identities (a wallet backer may have a linked
  // Farcaster sign-in, lib/activity.ts linkedFids), then for the labels: follows twice,
  // user_blocks twice, profiles, wallet_visibility (ORD-1176) and backer_privacy (ORD-1710), plus the linked ids of the viewer and of the backers.
  assert.equal(reads, 12);
});

test("FID session still reads activity scoped to its own Hearths", async () => {
  const { GET } = await import("./activity/route");
  const res = await GET(req(mintSession(FID) ?? undefined));
  assert.equal(res.status, 200);
  const rows = (await res.json()).data as { id: string; hearth: { slug: string } }[];
  assert.deepEqual(rows.map((row) => [row.id, row.hearth.slug]), [["fid-row", "fid"]]);
});

test("signed out is 401 before any data access", async () => {
  const { GET } = await import("./activity/route");
  const res = await GET(req());
  assert.equal(res.status, 401);
  assert.equal(reads, 0);
});
