import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { mintSession, SESSION_COOKIE } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";

const KEY = "test-only-session-secret-0123456789abcdef";
const ADMIN_FID = 1057869; // IMan, in ADMIN_FIDS
const NOT_ADMIN_FID = 4242;

type Row = { id: string; slug: string; metadata: Record<string, unknown> | null };
let rows: Row[] = [];
let reads = 0;
let updates: { id: string; metadata: unknown }[] = [];

// Just the calls this route makes: select().eq(...).maybeSingle() with "metadata->>key"
// filters, and update({ metadata }).eq("id", ...).
function field(r: Row, col: string): unknown {
  const m = /^metadata->>(.+)$/.exec(col);
  return m ? r.metadata?.[m[1]] : (r as Record<string, unknown>)[col];
}
const client = {
  from() {
    reads++;
    const filters: [string, unknown][] = [];
    let patch: Record<string, unknown> | null = null;
    const q = {
      select() { return q; },
      eq(col: string, v: unknown) { filters.push([col, v]); return q; },
      update(p: Record<string, unknown>) { patch = p; return q; },
      maybeSingle() {
        const hit = rows.filter((r) => filters.every(([c, v]) => field(r, c) === v));
        return Promise.resolve({ data: hit[0] ?? null, error: null });
      },
      then(resolve: (v: { data: null; error: null }) => void) {
        if (patch) {
          for (const r of rows.filter((x) => filters.every(([c, v]) => field(x, c) === v))) {
            Object.assign(r, patch);
            updates.push({ id: r.id, metadata: patch.metadata });
          }
        }
        resolve({ data: null, error: null });
      },
    };
    return q;
  },
};

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  reads = 0;
  updates = [];
  rows = [
    { id: "h1", slug: "iman-afrikah", metadata: { review: "approved", image: "https://x/y.png" } },
    { id: "h2", slug: "someone-else", metadata: { partner: "songchainn", songchainn_artist_id: "7" } },
    { id: "h3", slug: "other-partner", metadata: { partner: "elsewhere" } },
  ];
  setServiceClientForTests(client);
});
afterEach(() => {
  setServiceClientForTests(null);
  delete process.env.SPARKZ_SESSION_SECRET;
});

function post(body: unknown, fid?: number) {
  const headers = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin", "content-type": "application/json" });
  if (fid) headers.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest("https://trysparkz.com/api/admin/link-songchainn", { method: "POST", headers, body: JSON.stringify(body) });
}

test("link: no session or a non-admin is refused before the database", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(post({ slug: "iman-afrikah", artist_id: "3" }))).status, 401);
  assert.equal((await POST(post({ slug: "iman-afrikah", artist_id: "3" }, NOT_ADMIN_FID))).status, 401);
  assert.equal(reads, 0);
});

test("link: an admin links an existing Hearth, keeping the rest of its metadata", async () => {
  const { POST } = await import("./route");
  const res = await POST(post({ slug: "iman-afrikah", artist_id: "3" }, ADMIN_FID));
  assert.equal(res.status, 200);
  assert.deepEqual(rows[0].metadata, { review: "approved", image: "https://x/y.png", partner: "songchainn", songchainn_artist_id: "3" });
  // Again is a no-op.
  updates = [];
  const again = await POST(post({ slug: "iman-afrikah", artist_id: "3" }, ADMIN_FID));
  assert.equal(again.status, 200);
  assert.equal(updates.length, 0);
});

test("link: never relinks a Hearth or moves an artist already linked elsewhere", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(post({ slug: "someone-else", artist_id: "3" }, ADMIN_FID))).status, 400);
  assert.equal((await POST(post({ slug: "other-partner", artist_id: "3" }, ADMIN_FID))).status, 400);
  assert.equal((await POST(post({ slug: "iman-afrikah", artist_id: "7" }, ADMIN_FID))).status, 400);
  assert.equal((await POST(post({ slug: "missing", artist_id: "3" }, ADMIN_FID))).status, 400);
  assert.equal((await POST(post({ slug: "iman-afrikah", artist_id: "3", owner_fid: 1 }, ADMIN_FID))).status, 400);
  assert.equal(updates.length, 0);
});
