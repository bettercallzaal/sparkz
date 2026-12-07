import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

// A Hearth whose owner blocked the viewer is hidden from that viewer on every read route,
// with the answer a missing Hearth gets, a private no-store response, and a fail-closed read.
// user_blocks row: blocker_id = the Hearth owner, blocked_id = the viewer.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const OWNER = 8000;
const BLOCKED = 7000; // the owner blocked this viewer
const FRIEND = 7001; // nobody blocked this viewer
const OTHER_OWNER = 9000;
const H = "11111111-1111-4111-8111-111111111111"; // the owner's Hearth
const H2 = "22222222-2222-4222-8222-222222222222"; // an unrelated Hearth everyone sees
const MISSING = "33333333-3333-4333-8333-333333333333";
const AT = "2026-11-01T00:00:00Z";

let tables: FakeTables;
let restoreWarn: (() => void) | null = null;

function hearth(id: string, slug: string, ownerFid: number) {
  return {
    id, slug, name: `Name ${slug}`, type: "creator", status: "spark", bio: `Bio ${slug}`,
    owner_fid: ownerFid, owner_wallet: null, metadata: {}, economic_config: {}, created_at: AT,
  };
}

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = {
    hearths: [hearth(H, "theirs", OWNER), hearth(H2, "other", OTHER_OWNER)],
    user_blocks: [{ id: "k1", blocker_id: `fid:${OWNER}`, blocked_id: `fid:${BLOCKED}` }],
    sparks: [{ id: "s1", hearth_id: H, kind: "event", title: "Secret Spark", status: "live", created_at: AT }],
    hearth_backers: [
      { id: "b1", hearth_id: H, backer_id: `fid:${BLOCKED}`, backer_kind: "fid", kind: "boost", provider: "ledger", created_at: AT },
      { id: "b2", hearth_id: H, backer_id: `fid:${FRIEND}`, backer_kind: "fid", kind: "boost", provider: "ledger", created_at: AT },
      { id: "b3", hearth_id: H, backer_id: `fid:${OWNER}`, backer_kind: "fid", kind: "boost", provider: "ledger", created_at: AT },
    ],
    meme_receipts: [{ id: "r1", hearth_id: H, why_it_matched: "x", reach: 5, created_at: AT, published_at: AT }],
    hearth_bounties: [{ id: "q1", hearth_id: H, bounty_id: "not-a-number", tx_hash: "0x1", created_at: AT }],
  };
  setServiceClientForTests(fakeClient(tables));
  const warn = console.warn;
  const error = console.error;
  console.warn = () => {};
  console.error = () => {};
  restoreWarn = () => { console.warn = warn; console.error = error; };
});

afterEach(() => {
  restoreWarn?.();
  setServiceClientForTests(null);
});

// A client whose user_blocks reads fail, everything else works.
function failBlockReads() {
  const real = fakeClient(tables);
  const failing = new Proxy({}, {
    get(_t, prop) {
      if (prop === "then") return (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: "boom" } }).then(ok);
      return () => failing;
    },
  });
  setServiceClientForTests({ from: (t: string) => (t === "user_blocks" ? failing : real.from(t)) });
}

type Who = "blocked" | "friend" | "owner" | "anon";
const FID: Record<Exclude<Who, "anon">, number> = { blocked: BLOCKED, friend: FRIEND, owner: OWNER };

function req(path: string, who: Who) {
  const h = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (who !== "anon") h.set("cookie", `${SESSION_COOKIE}=${mintSession(FID[who])}`);
  return new NextRequest(`https://trysparkz.com${path}`, { method: "GET", headers: h });
}

function assertPrivate(res: Response) {
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.match(res.headers.get("vary") ?? "", /cookie/i);
}

const text = async (res: Response) => JSON.stringify(await res.clone().json());

// One table of routes: how to call each, and what in the body shows the Hearth.
interface Route {
  name: string;
  path: string;
  load: () => Promise<(r: NextRequest) => Promise<Response>>;
  // The signed-in viewers who may see it; "anon" is also expected to see it unless noted.
  leak: string; // a string that appears in the body only when the owner's Hearth is shown
  hiddenStatus: number; // status for a viewer the owner blocked
  byHearth?: boolean; // keyed by one Hearth: a failed block lookup gives the hidden answer, not a 500
  missingPath?: string; // the same request for a Hearth that does not exist
  anonStatus?: number; // 401 routes
}

const routes: Route[] = [
  { name: "GET /api/capsules", path: "/api/capsules", load: async () => (await import("./capsules/route")).GET, leak: "Name theirs", hiddenStatus: 200 },
  { name: "GET /api/capsules/by-fid", path: `/api/capsules/by-fid?fid=${OWNER}`, load: async () => (await import("./capsules/by-fid/route")).GET, leak: "Name theirs", hiddenStatus: 200 },
  { name: "GET /api/directory", path: "/api/directory", load: async () => (await import("./directory/route")).GET, leak: "Name theirs", hiddenStatus: 200 },
  { name: "GET /api/activity", path: "/api/activity", load: async () => (await import("./activity/route")).GET, leak: "Name theirs", hiddenStatus: 200 },
  { name: "GET /api/sparks", path: "/api/sparks?slug=theirs", load: async () => (await import("./sparks/route")).GET, leak: "Secret Spark", hiddenStatus: 400, byHearth: true, missingPath: "/api/sparks?slug=nope" },
  { name: "GET /api/backers", path: `/api/backers?hearth_id=${H}`, load: async () => (await import("./backers/route")).GET, leak: H, hiddenStatus: 404, byHearth: true, missingPath: `/api/backers?hearth_id=${MISSING}` },
  { name: "GET /api/receipts", path: `/api/receipts?hearth_id=${H}`, load: async () => (await import("./receipts/route")).GET, leak: "r1", hiddenStatus: 200, byHearth: true, missingPath: `/api/receipts?hearth_id=${MISSING}` },
  { name: "GET /api/hearth-bounties", path: `/api/hearth-bounties?hearth_id=${H}`, load: async () => (await import("./hearth-bounties/route")).GET, leak: "q1", hiddenStatus: 200, byHearth: true, missingPath: `/api/hearth-bounties?hearth_id=${MISSING}` },
];

for (const r of routes) {
  test(`${r.name}: a viewer the owner blocked gets the missing-Hearth answer, no-store`, async () => {
    const GET = await r.load();
    const res = await GET(req(r.path, "blocked"));
    assert.equal(res.status, r.hiddenStatus);
    assert.ok(!(await text(res)).includes(r.leak), "the owner's Hearth leaked to a blocked viewer");
    assertPrivate(res);
  });

  test(`${r.name}: an unblocked viewer, the owner and a signed-out visitor still see it`, async () => {
    const GET = await r.load();
    for (const who of ["friend", "owner", "anon"] as const) {
      const res = await GET(req(r.path, who));
      assert.equal(res.status, 200, `${who} status`);
      assert.ok((await text(res)).includes(r.leak), `${who} should see the Hearth`);
      assertPrivate(res);
    }
  });

  test(`${r.name}: a failed block lookup fails closed, nothing of the Hearth`, async () => {
    const GET = await r.load();
    failBlockReads();
    // A viewer with an identity needs the lookup; a signed-out visitor needs none.
    for (const who of ["blocked", "friend"] as const) {
      const res = await GET(req(r.path, who));
      // A route keyed by one Hearth answers as for a missing one (a 500 would say it exists).
      assert.equal(res.status, r.byHearth ? r.hiddenStatus : 500, `${who} status on lookup failure`);
      assert.ok(!(await text(res)).includes(r.leak));
      assertPrivate(res);
    }
  });

  if (r.missingPath) {
    test(`${r.name}: blocked viewer, failed lookup and missing Hearth give the identical answer`, async () => {
      const GET = await r.load();
      const missing = await GET(req(r.missingPath!, "friend"));
      const missingBody = await missing.clone().json();
      const blocked = await GET(req(r.path, "blocked"));
      assert.equal(blocked.status, missing.status);
      assert.deepEqual(await blocked.clone().json(), missingBody);
      const cacheHeaders = (res: Response) => [...res.headers].filter(([k]) => /cache|vary/i.test(k));
      assert.deepEqual(cacheHeaders(blocked), cacheHeaders(missing));
      failBlockReads();
      const failed = await GET(req(r.path, "friend"));
      assert.equal(failed.status, missing.status);
      assert.deepEqual(await failed.clone().json(), missingBody);
    });
  }
}

test("a blocked viewer's answer matches a Hearth that does not exist", async () => {
  const sparks = (await import("./sparks/route")).GET;
  const missing = await sparks(req("/api/sparks?slug=nope", "blocked"));
  const blocked = await sparks(req("/api/sparks?slug=theirs", "blocked"));
  assert.equal(blocked.status, missing.status);
  assert.deepEqual(await blocked.json(), await missing.json());

  const backers = (await import("./backers/route")).GET;
  const noBackers = await backers(req(`/api/backers?hearth_id=${MISSING}`, "blocked"));
  const blockedBackers = await backers(req(`/api/backers?hearth_id=${H}`, "blocked"));
  assert.equal(blockedBackers.status, noBackers.status);
  assert.deepEqual(await blockedBackers.json(), await noBackers.json());
});

test("the unrelated Hearth stays visible to the blocked viewer in every list", async () => {
  const cap = await (await (await import("./capsules/route")).GET(req("/api/capsules", "blocked"))).json();
  assert.deepEqual(cap.data.map((h: { slug: string }) => h.slug), ["other"]);
  const dir = await (await (await import("./directory/route")).GET(req("/api/directory", "blocked"))).json();
  assert.deepEqual(dir.data.map((h: { slug: string }) => h.slug), ["other"]);
});

test("a block is read by any identity on the session (wallet block hides from that wallet)", async () => {
  const ADDR = "0x" + "ab".repeat(20);
  tables.user_blocks.push({ id: "k2", blocker_id: `fid:${OWNER}`, blocked_id: ADDR });
  const { mintAddressSession } = await import("@/lib/session");
  const h = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin", cookie: `${SESSION_COOKIE}=${mintAddressSession(ADDR)}` });
  const res = await (await import("./capsules/route")).GET(new NextRequest("https://trysparkz.com/api/capsules", { headers: h }));
  assert.ok(!(await text(res)).includes("Name theirs"));
});

test("a wallet-owned Hearth is hidden when its owner wallet blocked the viewer", async () => {
  const WALLET = "0x" + "cd".repeat(20);
  tables.hearths.push({ ...hearth("44444444-4444-4444-8444-444444444444", "walleted", 0), owner_fid: null, owner_wallet: WALLET.toUpperCase().replace("0X", "0x") });
  tables.user_blocks.push({ id: "k3", blocker_id: WALLET, blocked_id: `fid:${FRIEND}` });
  const GET = (await import("./capsules/route")).GET;
  const hidden = await text(await GET(req("/api/capsules", "friend")));
  assert.ok(!hidden.includes("walleted"));
  const shown = await text(await GET(req("/api/capsules", "anon")));
  assert.ok(shown.includes("walleted"));
});

test("GET /api/me/backings: a Hearth whose owner blocked the viewer is left out", async () => {
  tables.hearth_backers.push({ id: "b4", hearth_id: H2, backer_id: `fid:${BLOCKED}`, backer_kind: "fid", kind: "boost", created_at: AT });
  const GET = (await import("./me/backings/route")).GET;
  const blocked = await GET(req("/api/me/backings", "blocked"));
  assert.deepEqual((await blocked.json()).data.map((h: { slug: string }) => h.slug), ["other"]);
  assertPrivate(blocked);
  const friend = await GET(req("/api/me/backings", "friend"));
  assert.deepEqual((await friend.json()).data.map((h: { slug: string }) => h.slug), ["theirs"]);
  const owner = await GET(req("/api/me/backings", "owner"));
  assert.deepEqual((await owner.json()).data.map((h: { slug: string }) => h.slug), ["theirs"]);
  assert.equal((await GET(req("/api/me/backings", "anon"))).status, 401);
  failBlockReads();
  assert.equal((await GET(req("/api/me/backings", "blocked"))).status, 500);
});

// The OG card route is a .tsx file the node test runner cannot load, so its Hearth read is
// tested through loadOgHearth, which the route calls; null means the generic card.
test("loadOgHearth: null (generic card) for a blocked viewer, same as a missing slug", async () => {
  const { loadOgHearth } = await import("@/lib/og-hearth");
  const { readSessionClaims } = await import("@/lib/session");
  const claims = (who: Exclude<Who, "anon">) => readSessionClaims(mintSession(FID[who]) ?? undefined);
  assert.equal(await loadOgHearth("nope", claims("blocked")), null);
  assert.equal(await loadOgHearth("theirs", claims("blocked")), null);
  assert.equal((await loadOgHearth("theirs", claims("friend")))?.name, "Name theirs");
  assert.equal((await loadOgHearth("theirs", claims("owner")))?.name, "Name theirs");
  assert.equal((await loadOgHearth("theirs", null))?.name, "Name theirs");
  const card = await loadOgHearth("theirs", claims("friend"));
  assert.ok(card && !("owner_fid" in card) && !("owner_wallet" in card), "owner fields never leave the loader");
});

test("loadOgHearth: a failed block lookup throws (the route then serves the generic card)", async () => {
  const { loadOgHearth } = await import("@/lib/og-hearth");
  const { readSessionClaims } = await import("@/lib/session");
  failBlockReads();
  await assert.rejects(() => loadOgHearth("theirs", readSessionClaims(mintSession(FRIEND) ?? undefined)));
});

test("the og route marks every ?slug= answer private no-store", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("./og/route.tsx", import.meta.url), "utf8");
  assert.match(src, /PRIVATE_NO_STORE_HEADERS/);
  assert.equal((src.match(/slugSize/g) ?? []).length >= 3, true, "found card and fallback card both use the private headers");
  assert.match(src, /loadOgHearth\(slug, sessionClaims\(req\)\)/);
});

// The route is a .tsx file the node test runner cannot load, so the review gate is pinned in two
// halves: the loader still hands back a pending or rejected Hearth (so the gate is the only thing
// keeping its name off the card), and the route only builds the named card behind isPublicReview.
test("og card gate: pending and rejected Hearths load but are not public, approved is", async () => {
  const { loadOgHearth } = await import("@/lib/og-hearth");
  const { isPublicReview } = await import("@/lib/sanitize");
  for (const [review, isPublic] of [["pending", false], ["rejected", false], ["approved", true]] as const) {
    tables.hearths.push({ ...hearth(`44444444-4444-4444-8444-44444444444${isPublic ? 1 : review === "pending" ? 2 : 3}`, `r-${review}`, OTHER_OWNER), metadata: { review } });
    const card = await loadOgHearth(`r-${review}`, null);
    assert.equal(card?.name, `Name r-${review}`, `${review} Hearth still loads, so only the route gate hides it`);
    assert.equal(isPublicReview(card?.metadata), isPublic, `${review} public flag`);
  }
});

test("og route: the named Hearth card sits behind isPublicReview, pending/rejected fall to the generic card", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("./og/route.tsx", import.meta.url), "utf8");
  const gate = src.match(/if \(c && isPublicReview\(c\.metadata\)\) \{/);
  assert.ok(gate, "the slug branch must gate the named card on isPublicReview(c.metadata)");
  const gateAt = gate.index ?? -1;
  const namedCardAt = src.indexOf("title={c.name}");
  const genericAt = src.indexOf('searchParams.get("title") ?? "Sparkz"', gateAt);
  assert.ok(namedCardAt > gateAt, "the card that shows c.name comes after the gate");
  assert.ok(genericAt > namedCardAt, "the generic title fallback follows the gated block");
  assert.equal((src.match(/title=\{c\.name\}/g) ?? []).length, 1, "c.name is shown in exactly one place");
});

test("GET /api/backers: a blocked admin session gets the same 404 as for an unknown Hearth", async () => {
  const ADMIN = 19640; // in ADMIN_FIDS (src/lib/admin-identities.ts)
  tables.user_blocks.push({ id: "ka", blocker_id: `fid:${OWNER}`, blocked_id: `fid:${ADMIN}` });
  const GET = (await import("./backers/route")).GET;
  const adminReq = (path: string) => {
    const h = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin", cookie: `${SESSION_COOKIE}=${mintSession(ADMIN)}` });
    return new NextRequest(`https://trysparkz.com${path}`, { headers: h });
  };
  const missing = await GET(adminReq(`/api/backers?hearth_id=${MISSING}`));
  const blocked = await GET(adminReq(`/api/backers?hearth_id=${H}`));
  assert.equal(missing.status, 404);
  assert.equal(blocked.status, 404);
  assert.deepEqual(await blocked.json(), await missing.json());
  // An admin nobody blocked still reads a Hearth that exists.
  tables.user_blocks.length = 0;
  assert.equal((await GET(adminReq(`/api/backers?hearth_id=${H}`))).status, 200);
});

test("GET /api/receipts: a blocked admin session gets the empty answer, not the full record", async () => {
  const ADMIN = 19640;
  tables.user_blocks.push({ id: "kr", blocker_id: `fid:${OWNER}`, blocked_id: `fid:${ADMIN}` });
  const h = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin", cookie: `${SESSION_COOKIE}=${mintSession(ADMIN)}` });
  const GET = (await import("./receipts/route")).GET;
  const res = await GET(new NextRequest(`https://trysparkz.com/api/receipts?hearth_id=${H}`, { headers: h }));
  assert.deepEqual((await res.json()).data, []);
});
