import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

// A failed read answers 500, not an empty or zero state that reads as "nothing here".
// Each test makes one table's reads fail and leaves every other table working.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const AGENT = "test-only-agent-token-0123456789"; // throwaway
const OWNER = 8000;
const H = "11111111-1111-4111-8111-111111111111";
const SIGNAL = "44444444-4444-4444-8444-444444444444";
const DRAFT = "55555555-5555-4555-8555-555555555555";
const AT = "2026-11-01T00:00:00Z";

let tables: FakeTables;
let restore: (() => void) | null = null;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  process.env.SPARKZ_AGENT_TOKEN = AGENT;
  tables = {
    hearths: [{
      id: H, slug: "theirs", name: "Theirs", type: "creator", status: "spark", bio: null,
      owner_fid: OWNER, owner_wallet: null, metadata: {}, economic_config: {}, created_at: AT,
    }],
    hearth_backers: [],
    meme_receipts: [],
    signals: [{ id: SIGNAL, hearth_id: H, status: "published", why_it_matched: "x" }],
    signal_drafts: [{ id: DRAFT, signal_id: SIGNAL, model: "m" }],
    user_blocks: [],
  };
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

// A client where every read of `failing` answers an error, everything else works.
function failTable(failing: string) {
  const real = fakeClient(tables);
  const broken: unknown = new Proxy({}, {
    get(_t, prop) {
      if (prop === "then") return (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: "boom" }, count: null }).then(ok);
      return () => broken;
    },
  });
  setServiceClientForTests({ from: (t: string) => (t === failing ? broken : real.from(t)) });
}

// Like failTable, but only the head-count read (select with { head: true }) of `table` fails;
// the row reads of that table work. This is the shape of the two count bugs.
function failCountOnly(table: string) {
  const real = fakeClient(tables);
  const broken: unknown = new Proxy({}, {
    get(_t, prop) {
      if (prop === "then") return (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: "boom" }, count: null }).then(ok);
      return () => broken;
    },
  });
  setServiceClientForTests({
    from: (t: string) => {
      const q = real.from(t) as unknown as Record<string, unknown>;
      if (t !== table) return q;
      return new Proxy(q, {
        get(target, prop) {
          if (prop === "select") {
            return (cols?: string, opts?: { head?: boolean }) => (opts?.head ? broken : (target.select as (...a: unknown[]) => unknown)(cols, opts));
          }
          const v = target[prop as string];
          return typeof v === "function" ? v.bind(target) : v;
        },
      });
    },
  });
}

function headers(extra: Record<string, string> = {}) {
  return new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin", ...extra });
}

test("activity: a failed receipt count is a 500, not zero receipts", async () => {
  failCountOnly("meme_receipts");
  const { GET } = await import("./activity/route");
  const res = await GET(new NextRequest("https://trysparkz.com/api/activity", { headers: headers() }));
  assert.equal(res.status, 500);
});

test("activity: a working read still answers 200", async () => {
  setServiceClientForTests(fakeClient(tables));
  const { GET } = await import("./activity/route");
  const res = await GET(new NextRequest("https://trysparkz.com/api/activity", { headers: headers() }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.stats.receipts, 0);
});

test("visibility: a failed backer count is a 500, not zero email backers", async () => {
  failTable("hearth_backers");
  const { GET } = await import("./capsules/visibility/route");
  const cookie = `${SESSION_COOKIE}=${mintSession(OWNER)}`;
  const res = await GET(new NextRequest(`https://trysparkz.com/api/capsules/visibility?hearth_id=${H}`, { headers: headers({ cookie }) }));
  assert.equal(res.status, 500);
});

test("approve: a failed existing-receipt read on a published signal is a 500", async () => {
  failTable("meme_receipts");
  const { POST } = await import("./signals/approve/route");
  const res = await POST(new NextRequest("https://trysparkz.com/api/signals/approve", {
    method: "POST",
    headers: headers({ "content-type": "application/json", "x-sparkz-admin-token": AGENT }),
    body: JSON.stringify({ signal_id: SIGNAL, draft_id: DRAFT }),
  }));
  assert.equal(res.status, 500);
});

test("approve: an already published signal with a working read returns its receipt", async () => {
  tables.meme_receipts.push({ id: "r1", hearth_id: H, signal_id: SIGNAL, created_at: AT });
  setServiceClientForTests(fakeClient(tables));
  const { POST } = await import("./signals/approve/route");
  const res = await POST(new NextRequest("https://trysparkz.com/api/signals/approve", {
    method: "POST",
    headers: headers({ "content-type": "application/json", "x-sparkz-admin-token": AGENT }),
    body: JSON.stringify({ signal_id: SIGNAL, draft_id: DRAFT }),
  }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.receipt.id, "r1");
});
