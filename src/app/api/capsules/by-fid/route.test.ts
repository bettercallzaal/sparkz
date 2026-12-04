import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient } from "@/lib/db/fake-client";

const KEY = "test-only-session-secret-0123456789abcdef";
const OWNER_FID = 123;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  setServiceClientForTests(fakeClient({
    hearths: [
      { id: "pending", slug: "pending", name: "Pending", type: "creator", status: "spark", bio: null, metadata: { review: "pending" }, owner_fid: OWNER_FID, created_at: "2026-11-01T00:00:00Z" },
      { id: "approved", slug: "approved", name: "Approved", type: "creator", status: "spark", bio: null, metadata: { review: "approved" }, owner_fid: OWNER_FID, created_at: "2026-11-02T00:00:00Z" },
      { id: "unreviewed", slug: "unreviewed", name: "Unreviewed", type: "creator", status: "spark", bio: null, metadata: { review: null }, owner_fid: OWNER_FID, created_at: "2026-11-03T00:00:00Z" },
    ],
    hearth_backers: [],
  }));
});

function req(fid?: number) {
  const headers = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (fid !== undefined) headers.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest(`https://trysparkz.com/api/capsules/by-fid?fid=${OWNER_FID}`, { method: "GET", headers });
}

async function slugs(request: NextRequest) {
  const { GET } = await import("./route");
  const response = await GET(request);
  assert.equal(response.status, 200);
  const body = await response.json();
  return body.data.map((hearth: { slug: string }) => hearth.slug).sort();
}

test("by-fid shows pending Hearth only to its owner", async () => {
  assert.deepEqual(await slugs(req()), ["approved", "unreviewed"]);
  assert.deepEqual(await slugs(req(OWNER_FID)), ["approved", "pending", "unreviewed"]);
  assert.deepEqual(await slugs(req(OWNER_FID + 1)), ["approved", "unreviewed"]);
});

// Incoming-block list longer than any list read can take (501 rows, none for the requested
// owner unless added). The route must use the exact owner lookup, not read the list.
const VIEWER_FID = 7000;
const BLOCKING_OWNER = 124;
const UNRELATED_OWNER = 125;
const hearthRow = (id: string, fid: number) => ({ id, slug: id, name: id, type: "creator", status: "spark", bio: null, metadata: { review: "approved" }, owner_fid: fid, created_at: "2026-11-01T00:00:00Z" });

function bigBlockSetup(extra: { blocker_id: string; blocked_id: string }[] = [], failBlocks = false) {
  const blocks = Array.from({ length: 501 }, (_, i) => ({ id: `b${i}`, blocker_id: `fid:${900000 + i}`, blocked_id: `fid:${VIEWER_FID}` }))
    .concat(extra.map((e, i) => ({ id: `x${i}`, ...e })));
  const real = fakeClient({
    hearths: [hearthRow("mine", VIEWER_FID), hearthRow("theirs", UNRELATED_OWNER), hearthRow("blocker", BLOCKING_OWNER)],
    hearth_backers: [],
    user_blocks: blocks,
  });
  if (!failBlocks) { setServiceClientForTests(real); return; }
  const failing: unknown = new Proxy({}, {
    get(_t, prop) {
      if (prop === "then") return (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: "boom" } }).then(ok);
      return () => failing;
    },
  });
  setServiceClientForTests({ from: (t: string) => (t === "user_blocks" ? failing : real.from(t)) } as never);
}

async function get(owner: number) {
  const headers = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin", cookie: `${SESSION_COOKIE}=${mintSession(VIEWER_FID)}` });
  const { GET } = await import("./route");
  const res = await GET(new NextRequest(`https://trysparkz.com/api/capsules/by-fid?fid=${owner}`, { method: "GET", headers }));
  return res;
}

test("by-fid with 501 incoming blocks: own Hearths still load", async () => {
  bigBlockSetup();
  const res = await get(VIEWER_FID);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data.map((h: { slug: string }) => h.slug), ["mine"]);
  assert.equal(res.headers.get("Cache-Control"), "private, no-store");
  assert.match(res.headers.get("Vary") ?? "", /cookie/i);
});

test("by-fid with 501 incoming blocks: an owner who never blocked the viewer still loads", async () => {
  bigBlockSetup();
  const res = await get(UNRELATED_OWNER);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data.map((h: { slug: string }) => h.slug), ["theirs"]);
});

test("by-fid with 501 incoming blocks: an owner who blocked the viewer is hidden", async () => {
  bigBlockSetup([{ blocker_id: `fid:${BLOCKING_OWNER}`, blocked_id: `fid:${VIEWER_FID}` }]);
  const res = await get(BLOCKING_OWNER);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data, []);
  assert.equal(res.headers.get("Cache-Control"), "private, no-store");
});

test("by-fid hides the Hearths when the exact block read fails (fails closed)", async () => {
  bigBlockSetup([], true);
  const res = await get(UNRELATED_OWNER);
  assert.equal(res.status, 500);
  const text = await res.text();
  assert.doesNotMatch(text, /theirs/);
  assert.equal(res.headers.get("Cache-Control"), "private, no-store");
});
