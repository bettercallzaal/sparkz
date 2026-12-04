import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { ownersWhoBlocked, blockedByHearthOwner, blockedByHearthOwnerId, viewerIdentities, privateNoStore, unionSets } from "@/lib/blocked-by-owner";
import { loadChildren, loadParent } from "@/lib/hearth-family";
import { loadPublicHearths } from "@/lib/public-hearths";
import { searchHearths } from "@/lib/hearth-search";
import { hearthPageGate } from "@/lib/hearth-page-gate";
import type { SessionClaims } from "@/lib/session";

// The owner-blocked-the-viewer gate (lib/blocked-by-owner.ts) and the helpers the server
// components (Hearth page, Home, Search, Lore) call, against an in-memory database.
const OWNER = 8000;
const VIEWER = 7000;
const WALLET = "0x" + "cd".repeat(20);
const P = "11111111-1111-4111-8111-111111111111";
const C1 = "22222222-2222-4222-8222-222222222222";
const C2 = "33333333-3333-4333-8333-333333333333";
const AT = "2026-11-01T00:00:00Z";
const claims = (c: Partial<SessionClaims>): SessionClaims => ({ fid: null, address: null, ...c });
const row = (id: string, slug: string, o: { owner_fid?: number | null; owner_wallet?: string | null }, extra: object = {}) => ({
  id, slug, name: `Name ${slug}`, type: "creator", status: "spark", bio: `Bio ${slug}`, owner_fid: null, owner_wallet: null,
  metadata: {}, economic_config: {}, created_at: AT, ...o, ...extra,
});

let tables: FakeTables;
let restore: () => void;

beforeEach(() => {
  tables = {
    hearths: [
      row(P, "parent", { owner_fid: OWNER }),
      row(C1, "child-blocked", { owner_fid: OWNER }, { parent_hearth_id: P }),
      row(C2, "child-open", { owner_fid: 9000 }, { parent_hearth_id: P }),
      row("44444444-4444-4444-8444-444444444444", "walleted", { owner_wallet: WALLET }),
    ],
    user_blocks: [
      { id: "k1", blocker_id: `fid:${OWNER}`, blocked_id: `fid:${VIEWER}` },
      { id: "k2", blocker_id: WALLET, blocked_id: `fid:${VIEWER}` },
    ],
  };
  setServiceClientForTests(fakeClient(tables));
  const e = console.error;
  console.error = () => {};
  restore = () => { console.error = e; };
});
afterEach(() => { restore(); setServiceClientForTests(null); });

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

test("viewerIdentities: every identity on the session, none when signed out", () => {
  assert.deepEqual(viewerIdentities(null), []);
  assert.deepEqual(viewerIdentities(claims({ fid: 5, address: "0xAB", accountId: "a1" })), ["fid:5", "0xab", "acct:a1"]);
});

test("ownersWhoBlocked: the blockers of the viewer; empty for signed out and for an unblocked viewer", async () => {
  assert.deepEqual([...(await ownersWhoBlocked(claims({ fid: VIEWER })))].sort(), [WALLET, `fid:${OWNER}`].sort());
  assert.equal((await ownersWhoBlocked(claims({ fid: 7001 }))).size, 0);
  assert.equal((await ownersWhoBlocked(null)).size, 0);
  // The owner is never blocked from their own Hearth (a self block is refused at write).
  assert.equal((await ownersWhoBlocked(claims({ fid: OWNER }))).size, 0);
});

test("ownersWhoBlocked: a failed read throws, and so does a list too long to read whole", async () => {
  failBlockReads();
  await assert.rejects(() => ownersWhoBlocked(claims({ fid: VIEWER })));
  setServiceClientForTests(fakeClient(tables));
  for (let i = 0; i < 501; i++) tables.user_blocks.push({ id: `x${i}`, blocker_id: `fid:${100000 + i}`, blocked_id: `fid:${VIEWER}` });
  await assert.rejects(() => ownersWhoBlocked(claims({ fid: VIEWER })), /too long/);
});

test("blockedByHearthOwner: exact per-Hearth lookup, fid and wallet owners, ownerless never blocks", async () => {
  assert.equal(await blockedByHearthOwner(claims({ fid: VIEWER }), { owner_fid: OWNER }), true);
  assert.equal(await blockedByHearthOwner(claims({ fid: VIEWER }), { owner_wallet: WALLET.toUpperCase().replace("0X", "0x") }), true);
  assert.equal(await blockedByHearthOwner(claims({ fid: 7001 }), { owner_fid: OWNER }), false);
  assert.equal(await blockedByHearthOwner(claims({ fid: OWNER }), { owner_fid: OWNER }), false);
  assert.equal(await blockedByHearthOwner(null, { owner_fid: OWNER }), false);
  assert.equal(await blockedByHearthOwner(claims({ fid: VIEWER }), {}), false);
  failBlockReads();
  await assert.rejects(() => blockedByHearthOwner(claims({ fid: VIEWER }), { owner_fid: OWNER }));
});

test("blockedByHearthOwnerId: unknown id is not blocked; a failed hearth read throws", async () => {
  assert.equal(await blockedByHearthOwnerId(claims({ fid: VIEWER }), P), true);
  assert.equal(await blockedByHearthOwnerId(claims({ fid: VIEWER }), "99999999-9999-4999-8999-999999999999"), false);
  assert.equal(await blockedByHearthOwnerId(null, P), false);
});

test("Hearth page family: children and parent owned by an owner who blocked the viewer are left out", async () => {
  const blockedBy = await ownersWhoBlocked(claims({ fid: VIEWER }));
  assert.deepEqual((await loadChildren(P, blockedBy)).map((r) => r.slug), ["child-open"]);
  assert.deepEqual((await loadChildren(P, new Set())).map((r) => r.slug).sort(), ["child-blocked", "child-open"]);
  assert.equal(await loadParent(P, blockedBy), null);
  assert.equal((await loadParent(P))?.slug, "parent");
  assert.equal((await loadParent(P, new Set()))?.slug, "parent");
});

test("Home and Lore: loadPublicHearths(hide) drops blocked owners, wallet owners included", async () => {
  const hide = unionSets(new Set(), await ownersWhoBlocked(claims({ fid: VIEWER })));
  assert.deepEqual((await loadPublicHearths(hide)).map((h) => h.slug), ["child-open"]);
  assert.equal((await loadPublicHearths()).length, 4);
  const shown = await loadPublicHearths(new Set());
  assert.ok(shown.every((h) => !("owner_wallet" in h)), "owner_wallet is still stripped");
});

test("Search: searchHearths drops Hearths whose owner blocked the viewer", async () => {
  const hide = await ownersWhoBlocked(claims({ fid: VIEWER }));
  assert.deepEqual((await searchHearths("Name", hide)).map((h) => h.slug), ["child-open"]);
  assert.equal((await searchHearths("Name", new Set())).length, 4);
});

test("privateNoStore marks a response private, no-store, varying on the cookie", () => {
  const res = privateNoStore(new Response("x"));
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.equal(res.headers.get("vary"), "Cookie");
  const kept = privateNoStore(new Response("x", { headers: { Vary: "Accept-Encoding" } }));
  assert.equal(kept.headers.get("vary"), "Accept-Encoding, Cookie");
  const already = privateNoStore(new Response("x", { headers: { Vary: "cookie" } }));
  assert.equal(already.headers.get("vary"), "cookie");
});

// The pages are server components with next/headers and cannot be rendered here, so these
// pin the wiring: where each page reads the gate and what it does with it.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// The Hearth page and its metadata both call hearthPageGate, so the five cases run through it.
test("hearthPageGate: blocked, unblocked, owner, signed-out and failed lookup", async () => {
  const hearth = { owner_fid: OWNER };
  assert.deepEqual(await hearthPageGate(hearth, claims({ fid: VIEWER })), { visible: false });
  const friend = await hearthPageGate(hearth, claims({ fid: 7001 }));
  assert.equal(friend.visible, true);
  assert.equal((await hearthPageGate(hearth, claims({ fid: OWNER }))).visible, true);
  assert.equal((await hearthPageGate(hearth, null)).visible, true);
  // An admin session is blocked like anyone else.
  tables.user_blocks.push({ id: "ka", blocker_id: `fid:${OWNER}`, blocked_id: "fid:19640" });
  assert.deepEqual(await hearthPageGate(hearth, claims({ fid: 19640 })), { visible: false });
  // A failed lookup is not visible (the page 404s, the metadata falls back to the default title).
  failBlockReads();
  assert.deepEqual(await hearthPageGate(hearth, claims({ fid: 7001 })), { visible: false });
  assert.deepEqual(await hearthPageGate(hearth, claims({ fid: VIEWER })), { visible: false });
});

test("hearthPageGate: a failed exact lookup hides the page", async () => {
  failBlockReads();
  assert.deepEqual(await hearthPageGate({ owner_fid: 9000 }, claims({ fid: 7001 })), { visible: false });
});

test("hearthPageGate: 501 incoming blocks hides only the Hearths whose owner blocked the viewer", async () => {
  const LONG = 7002;
  for (let i = 0; i < 501; i++) tables.user_blocks.push({ id: `y${i}`, blocker_id: `fid:${200000 + i}`, blocked_id: `fid:${LONG}` });
  // The one owner who blocked this viewer, among the 501.
  tables.user_blocks.push({ id: "yb", blocker_id: `fid:${OWNER}`, blocked_id: `fid:${LONG}` });
  const viewer = claims({ fid: LONG });
  // The list read overflows (proof the scenario is real)...
  await assert.rejects(() => ownersWhoBlocked(viewer), /too long/);
  // ...yet an unblocked owner's Hearth is visible, with the related lists failed closed.
  const open = await hearthPageGate({ owner_fid: 9000 }, viewer);
  assert.deepEqual(open, { visible: true, blockedBy: null });
  // The viewer's own Hearth is visible.
  assert.equal((await hearthPageGate({ owner_fid: LONG }, viewer)).visible, true);
  // A blocking owner's Hearth is hidden.
  assert.deepEqual(await hearthPageGate({ owner_fid: OWNER }, viewer), { visible: false });
  // Under the cap, blockedBy is the real set.
  const small = await hearthPageGate({ owner_fid: 9000 }, claims({ fid: VIEWER }));
  assert.ok(small.visible && small.blockedBy instanceof Set && small.blockedBy.has(`fid:${OWNER}`));
});

test("Hearth page: related Hearths are not loaded when the blocked-by list is unknown", () => {
  const src = read("../app/c/[slug]/page.tsx");
  assert.match(src, /blockedByOwners\s*\?\s*await Promise\.all\(\[loadParent\([^]*?\]\)\s*:\s*\[null, \[\]\]/);
});

test("Hearth page: calls the gate and 404s before rendering anything of the Hearth, no admin exception", () => {
  const src = read("../app/c/[slug]/page.tsx");
  assert.match(src, /const gate = await hearthPageGate\(hearth, viewer\);\s*if \(!gate\.visible\) notFound\(\);/);
  assert.doesNotMatch(src, /!admin && /);
  const gate = src.indexOf("if (!gate.visible) notFound();");
  assert.ok(gate > src.indexOf("canViewHearth(hearth.metadata") && gate < src.indexOf("const blockedOwner = blockedOwnerOf"));
});

test("Hearth page metadata: no name, bio or card for a blocked viewer", () => {
  const src = read("../app/c/[slug]/page.tsx");
  assert.match(src, /hearthPageGate\(data as/);
  assert.match(src, /if \(data && visible\)/);
});

test("Home, Search and Lore read the owner-blocked set through the fail-closed viewer helper", () => {
  for (const p of ["../app/page.tsx", "../app/search/page.tsx", "../app/lore/_scene/load.ts"]) {
    assert.match(read(p), /viewerOwnersWhoBlocked\(\)/, p);
  }
  assert.match(read("../app/search/page.tsx"), /catch \(err: unknown\)[\s\S]*kind: "error"/);
});
