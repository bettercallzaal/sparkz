import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession, type SessionClaims } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { setBaseClientForTests } from "@/lib/poidh/client";
import { loadVisibleHearth } from "@/lib/visible-hearth";
import { hearthMetadata, hearthCard, FALLBACK_METADATA } from "@/lib/hearth-share";

// Every surface that looks a Hearth up by slug or id shows it to the same viewers the
// Hearth page does: an approved (or unreviewed) Hearth to everyone, a pending or rejected
// one only to its owner and an admin. Anyone else gets the answer an unknown Hearth gets.
// Runs against an in-memory database (src/lib/db/fake-client.ts).
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const OWNER = 5000;
const STRANGER = 6000;
const ADMIN = 19640; // in ADMIN_FIDS (src/lib/admin-identities.ts)

const OPEN = { id: "11111111-1111-4111-8111-111111111111", slug: "open-one", review: undefined };
const PENDING = { id: "22222222-2222-4222-8222-222222222222", slug: "pending-one", review: "pending" };
const REJECTED = { id: "33333333-3333-4333-8333-333333333333", slug: "rejected-one", review: "rejected" };
const HIDDEN = [PENDING, REJECTED];
const UNKNOWN = { id: "44444444-4444-4444-8444-444444444444", slug: "no-such-one" };

const claims = (fid: number): SessionClaims => ({ fid, address: null }) as SessionClaims;

let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = { hearths: [], sparks: [], hearth_bounties: [], hearth_backers: [], meme_receipts: [] };
  for (const h of [OPEN, PENDING, REJECTED]) {
    tables.hearths.push({
      id: h.id,
      slug: h.slug,
      name: `Name of ${h.slug}`,
      bio: `Bio of ${h.slug}`,
      type: "creator",
      status: "active",
      owner_fid: OWNER,
      owner_wallet: null,
      metadata: h.review ? { review: h.review } : {},
    });
    tables.sparks.push({ id: crypto.randomUUID(), hearth_id: h.id, kind: "moment", title: `Spark of ${h.slug}`, status: "live", created_at: "2026-11-19T10:00:00Z" });
    tables.hearth_bounties.push({ id: crypto.randomUUID(), hearth_id: h.id, bounty_id: 9, tx_hash: "0x" + "ab".repeat(32), created_at: "2026-11-19T10:00:00Z" });
    tables.hearth_backers.push({ id: crypto.randomUUID(), hearth_id: h.id, provider: "ledger", backer_kind: "fid", backer_id: "7", kind: "boost", created_at: "2026-11-19T10:00:00Z" });
    tables.meme_receipts.push({ id: crypto.randomUUID(), hearth_id: h.id, created_at: "2026-11-19T10:00:00Z" });
  }
  setServiceClientForTests(fakeClient(tables));
  // No chain reads in tests: every bounty read fails, which the list reports as chain: null.
  setBaseClientForTests({ readContract: async () => { throw new Error("no chain in tests"); } });
});

function req(path: string, fid?: number) {
  const h = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (fid) h.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest(`https://trysparkz.com${path}`, { method: "GET", headers: h });
}

const VIEWERS: { who: string; fid?: number }[] = [{ who: "signed out" }, { who: "a stranger", fid: STRANGER }];

// --- the loader itself ---

test("loader: an open Hearth is returned to everyone", async () => {
  for (const v of [null, claims(STRANGER), claims(OWNER), claims(ADMIN)]) {
    const h = await loadVisibleHearth<{ name: string }>({ slug: OPEN.slug }, "name", v);
    assert.equal(h?.name, "Name of open-one");
  }
});

test("loader: a pending or rejected Hearth is null for signed out and a stranger, by slug and by id", async () => {
  for (const h of HIDDEN) {
    for (const v of [null, claims(STRANGER)]) {
      assert.equal(await loadVisibleHearth({ slug: h.slug }, "name", v), null);
      assert.equal(await loadVisibleHearth({ id: h.id }, "name", v), null);
    }
  }
});

test("loader: a pending or rejected Hearth is returned to its owner and an admin", async () => {
  for (const h of HIDDEN) {
    for (const v of [claims(OWNER), claims(ADMIN)]) {
      const got = await loadVisibleHearth<{ name: string }>({ slug: h.slug }, "name", v);
      assert.equal(got?.name, `Name of ${h.slug}`);
    }
  }
});

// --- page head tags ---

test("page metadata: a hidden Hearth gets the same fallback as an unknown slug", async () => {
  assert.deepEqual(await hearthMetadata(UNKNOWN.slug, null), FALLBACK_METADATA);
  for (const h of HIDDEN) {
    for (const v of [null, claims(STRANGER)]) {
      const meta = await hearthMetadata(h.slug, v);
      assert.deepEqual(meta, FALLBACK_METADATA);
      assert.ok(!JSON.stringify(meta).includes(`Name of ${h.slug}`));
      assert.ok(!JSON.stringify(meta).includes(`Bio of ${h.slug}`));
    }
  }
});

test("page metadata: an open Hearth, and a hidden one for its owner, carry name and bio", async () => {
  assert.equal((await hearthMetadata(OPEN.slug, null)).title, "Name of open-one");
  for (const h of HIDDEN) {
    const meta = await hearthMetadata(h.slug, claims(OWNER));
    assert.equal(meta.title, `Name of ${h.slug}`);
    assert.equal(meta.description, `Bio of ${h.slug}`);
  }
});

// --- share image ---

test("share image: a hidden Hearth draws the generic card, like an unknown slug", async () => {
  assert.equal(await hearthCard(UNKNOWN.slug, null), null);
  for (const h of HIDDEN) {
    for (const v of [null, claims(STRANGER)]) assert.equal(await hearthCard(h.slug, v), null);
  }
});

test("share image: an open Hearth, and a hidden one for an admin, draw the Hearth card", async () => {
  assert.equal((await hearthCard(OPEN.slug, null))?.name, "Name of open-one");
  for (const h of HIDDEN) assert.equal((await hearthCard(h.slug, claims(ADMIN)))?.name, `Name of ${h.slug}`);
});

// --- Sparks list ---

test("sparks GET: a hidden Hearth answers exactly like an unknown slug", async () => {
  const { GET } = await import("@/app/api/sparks/route");
  const unknown = await GET(req(`/api/sparks?slug=${UNKNOWN.slug}`));
  const unknownBody = await unknown.json();
  for (const h of HIDDEN) {
    for (const v of VIEWERS) {
      const res = await GET(req(`/api/sparks?slug=${h.slug}`, v.fid));
      assert.equal(res.status, unknown.status, `${h.slug}, ${v.who}`);
      assert.deepEqual(await res.json(), unknownBody, `${h.slug}, ${v.who}`);
    }
  }
});

test("sparks GET: an open Hearth lists its Sparks; a hidden one lists them for its owner", async () => {
  const { GET } = await import("@/app/api/sparks/route");
  const open = await (await GET(req(`/api/sparks?slug=${OPEN.slug}`))).json();
  assert.equal(open.data.length, 1);
  for (const h of HIDDEN) {
    const res = await GET(req(`/api/sparks?slug=${h.slug}`, OWNER));
    assert.equal(res.status, 200);
    assert.equal((await res.json()).data[0].title, `Spark of ${h.slug}`);
  }
});

// --- bounties list ---

test("bounties GET: a hidden Hearth lists no bounties, like an unknown id", async () => {
  const { GET } = await import("@/app/api/hearth-bounties/route");
  const unknown = await (await GET(req(`/api/hearth-bounties?hearth_id=${UNKNOWN.id}`))).json();
  assert.deepEqual(unknown.data.bounties, []);
  for (const h of HIDDEN) {
    for (const v of VIEWERS) {
      const res = await GET(req(`/api/hearth-bounties?hearth_id=${h.id}`, v.fid));
      assert.equal(res.status, 200);
      assert.deepEqual((await res.json()).data.bounties, [], `${h.slug}, ${v.who}`);
    }
  }
});

test("bounties GET: an open Hearth lists its bounty; a hidden one lists it for its owner", async () => {
  const { GET } = await import("@/app/api/hearth-bounties/route");
  const open = await (await GET(req(`/api/hearth-bounties?hearth_id=${OPEN.id}`))).json();
  assert.equal(open.data.bounties.length, 1);
  for (const h of HIDDEN) {
    const res = await (await GET(req(`/api/hearth-bounties?hearth_id=${h.id}`, OWNER))).json();
    assert.equal(res.data.bounties.length, 1);
  }
});

// --- backers list ---

test("backers GET: a hidden Hearth is 404 like an unknown id; its owner and an admin see the list", async () => {
  const { GET } = await import("@/app/api/backers/route");
  assert.equal((await GET(req(`/api/backers?hearth_id=${UNKNOWN.id}`))).status, 404);
  assert.equal((await GET(req(`/api/backers?hearth_id=${OPEN.id}`))).status, 200);
  for (const h of HIDDEN) {
    for (const v of VIEWERS) {
      assert.equal((await GET(req(`/api/backers?hearth_id=${h.id}`, v.fid))).status, 404, `${h.slug}, ${v.who}`);
    }
    for (const fid of [OWNER, ADMIN]) {
      const res = await GET(req(`/api/backers?hearth_id=${h.id}`, fid));
      assert.equal(res.status, 200);
      assert.equal((await res.json()).data.length, 1);
    }
  }
});

// --- receipts trail ---

test("receipts GET: a hidden Hearth has an empty trail for the public; an open one does not", async () => {
  const { GET } = await import("@/app/api/receipts/route");
  assert.equal((await (await GET(req(`/api/receipts?hearth_id=${OPEN.id}`))).json()).data.length, 1);
  for (const h of HIDDEN) {
    for (const v of VIEWERS) {
      const res = await GET(req(`/api/receipts?hearth_id=${h.id}`, v.fid));
      assert.equal(res.status, 200);
      assert.deepEqual((await res.json()).data, [], `${h.slug}, ${v.who}`);
    }
    assert.equal((await (await GET(req(`/api/receipts?hearth_id=${h.id}`, ADMIN))).json()).data.length, 1);
  }
});
