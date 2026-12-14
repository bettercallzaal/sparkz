import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

// A pending or rejected Hearth is not public. Its child reads (Sparks, receipts, bounties)
// answer signed-out and wrong-role callers as for a Hearth with nothing on it, and still
// serve its owner. Approved and unflagged Hearths stay public.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const OWNER = 8000;
const STRANGER = 7000;
const AT = "2026-11-01T00:00:00Z";
const IDS = {
  pending: "11111111-1111-4111-8111-111111111111",
  rejected: "22222222-2222-4222-8222-222222222222",
  approved: "33333333-3333-4333-8333-333333333333",
  plain: "44444444-4444-4444-8444-444444444444",
};
const META: Record<keyof typeof IDS, Record<string, unknown>> = {
  pending: { review: "pending" },
  rejected: { review: "rejected" },
  approved: { review: "approved" },
  plain: {},
};

let tables: FakeTables;
let restore: (() => void) | null = null;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  const kinds = Object.keys(IDS) as Array<keyof typeof IDS>;
  tables = {
    hearths: kinds.map((k) => ({
      id: IDS[k], slug: k, name: `Name ${k}`, type: "creator", status: "spark", bio: `Bio ${k}`,
      owner_fid: OWNER, owner_wallet: null, metadata: META[k], economic_config: {}, created_at: AT,
    })),
    user_blocks: [],
    sparks: kinds.map((k) => ({
      id: `s-${k}`, hearth_id: IDS[k], kind: "event", title: `Spark ${k}`, status: "live", created_at: AT,
    })),
    meme_receipts: kinds.map((k) => ({
      id: `r-${k}`, hearth_id: IDS[k], why_it_matched: "x", reach: 5, created_at: AT, published_at: AT,
    })),
    // bounty_id is not a number, so the chain read is skipped and no network is touched.
    hearth_bounties: kinds.map((k) => ({
      id: `q-${k}`, hearth_id: IDS[k], bounty_id: "not-a-number", tx_hash: "0x1", created_at: AT,
    })),
  };
  setServiceClientForTests(fakeClient(tables));
  const warn = console.warn;
  const error = console.error;
  console.warn = () => {};
  console.error = () => {};
  restore = () => { console.warn = warn; console.error = error; };
});

afterEach(() => {
  restore?.();
  setServiceClientForTests(null);
});

type Who = "anon" | "stranger" | "owner";
const FID = { stranger: STRANGER, owner: OWNER };

function req(path: string, who: Who) {
  const h = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (who !== "anon") h.set("cookie", `${SESSION_COOKIE}=${mintSession(FID[who])}`);
  return new NextRequest(`https://trysparkz.com${path}`, { method: "GET", headers: h });
}

const HIDDEN = ["pending", "rejected"] as const;
const SHOWN = ["approved", "plain"] as const;

test("GET /api/sparks: pending and rejected Hearths answer signed-out and wrong-role callers as missing", async () => {
  const { GET } = await import("./sparks/route");
  for (const k of HIDDEN) {
    for (const who of ["anon", "stranger"] as const) {
      const res = await GET(req(`/api/sparks?slug=${k}`, who));
      const body = JSON.stringify(await res.clone().json());
      assert.equal(res.status, 400, `${k} as ${who}`);
      assert.equal(res.headers.get("cache-control"), "private, no-store");
      assert.ok(!body.includes(`Spark ${k}`), `${k} Spark title never leaves`);
    }
    const owner = await GET(req(`/api/sparks?slug=${k}`, "owner"));
    assert.equal(owner.status, 200);
    assert.equal((await owner.json()).data[0].title, `Spark ${k}`);
  }
  for (const k of SHOWN) {
    const res = await GET(req(`/api/sparks?slug=${k}`, "anon"));
    assert.equal(res.status, 200);
    assert.equal((await res.json()).data[0].title, `Spark ${k}`);
  }
});

test("GET /api/receipts: pending and rejected Hearths have no public trail", async () => {
  const { GET } = await import("./receipts/route");
  for (const k of HIDDEN) {
    for (const who of ["anon", "stranger"] as const) {
      const res = await GET(req(`/api/receipts?hearth_id=${IDS[k]}`, who));
      assert.equal(res.status, 200);
      assert.deepEqual((await res.json()).data, [], `${k} as ${who}`);
      assert.equal(res.headers.get("cache-control"), "private, no-store");
    }
    const owner = await GET(req(`/api/receipts?hearth_id=${IDS[k]}`, "owner"));
    assert.equal((await owner.json()).data.length, 1, `${k} as owner`);
  }
  for (const k of SHOWN) {
    const res = await GET(req(`/api/receipts?hearth_id=${IDS[k]}`, "anon"));
    assert.equal((await res.json()).data.length, 1, `${k} stays public`);
  }
});

test("GET /api/hearth-bounties: pending and rejected Hearths list nothing for other callers", async () => {
  const { GET } = await import("./hearth-bounties/route");
  for (const k of HIDDEN) {
    for (const who of ["anon", "stranger"] as const) {
      const res = await GET(req(`/api/hearth-bounties?hearth_id=${IDS[k]}`, who));
      assert.equal(res.status, 200);
      assert.deepEqual((await res.json()).data, { bounties: [] }, `${k} as ${who}`);
    }
    const owner = await GET(req(`/api/hearth-bounties?hearth_id=${IDS[k]}`, "owner"));
    assert.equal((await owner.json()).data.bounties.length, 1, `${k} as owner`);
  }
  for (const k of SHOWN) {
    const res = await GET(req(`/api/hearth-bounties?hearth_id=${IDS[k]}`, "anon"));
    assert.equal((await res.json()).data.bounties.length, 1, `${k} stays public`);
  }
});

test("the review gate fails closed when the Hearth read fails", async () => {
  const real = fakeClient(tables);
  const failing = new Proxy({}, {
    get(_t, prop) {
      if (prop === "then") return (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: "boom" } }).then(ok);
      return () => failing;
    },
  });
  setServiceClientForTests({ from: (t: string) => (t === "hearths" ? failing : real.from(t)) });
  const { GET } = await import("./receipts/route");
  const res = await GET(req(`/api/receipts?hearth_id=${IDS.approved}`, "anon"));
  assert.deepEqual((await res.json()).data, []);
});
