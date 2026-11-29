import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

// /api/me/hearths with the My Hearths chips, search and sort (ORD-1048 part 2). The
// role, search and sort are Zod-checked; counts come from one hearth_backers read.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const ME = 501;
const OTHER = 777;

let tables: FakeTables;
let backerReads = 0;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = {
    hearths: [
      { id: "h-mine", slug: "mine", name: "Mine", type: "oss", status: "spark", bio: "My open-source tools", owner_fid: ME, metadata: {}, created_at: "2026-11-01" },
      { id: "h-pend", slug: "pend", name: "Pending one", type: "oss", status: "spark", bio: null, owner_fid: ME, metadata: { review: "pending" }, created_at: "2026-11-03" },
      { id: "h-theirs", slug: "theirs", name: "Theirs", type: "creator", status: "tokenized", bio: "A music Hearth", owner_fid: OTHER, metadata: {}, created_at: "2026-11-02" },
      { id: "h-other", slug: "other", name: "Not mine", type: "creator", status: "spark", bio: "", owner_fid: OTHER, metadata: {}, created_at: "2026-11-02" },
    ],
    hearth_backers: [
      { hearth_id: "h-theirs", backer_id: `fid:${ME}`, kind: "boost", created_at: "2026-11-10" },
      { hearth_id: "h-theirs", backer_id: `fid:${OTHER}`, kind: "boost", created_at: "2026-11-21" },
      { hearth_id: "h-mine", backer_id: `fid:${OTHER}`, kind: "boost", created_at: "2026-11-11" },
      { hearth_id: "h-mine", backer_id: `fid:${OTHER}`, kind: "boost", created_at: "2026-11-12" },
      { hearth_id: "h-mine", backer_id: "fid:42", kind: "backing", created_at: "2026-11-13" },
      { hearth_id: "h-other", backer_id: "fid:42", kind: "boost", created_at: "2026-11-29" },
    ],
    team_signups: [],
  };
  backerReads = 0;
  const base = fakeClient(tables);
  // Count reads of hearth_backers, to prove the counts are not one query per row.
  setServiceClientForTests({
    from(table: string) {
      if (table === "hearth_backers") backerReads += 1;
      return base.from(table);
    },
  } as unknown as typeof base);
});

function req(path: string, fid?: number) {
  const h = new Headers();
  if (fid) h.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest(`https://trysparkz.com${path}`, { headers: h });
}

type Row = { slug: string; roles: string[]; description: string; boosts: number; backers: number; last_activity: string; pill: { label: string } };

async function get(path: string, fid = ME) {
  const { GET } = await import("./route");
  const res = await GET(req(path, fid));
  return { status: res.status, body: (await res.json()) as { ok: boolean; data: Row[]; meta: { counts: Record<string, number>; query: unknown } } };
}

test("auth: signed out is a 401 for every filter, before any read", async () => {
  const { GET } = await import("./route");
  for (const path of ["/api/me/hearths", "/api/me/hearths?role=owner", "/api/me/hearths?q=mine&sort=name"]) {
    const res = await GET(req(path));
    assert.equal(res.status, 401, path);
  }
  assert.equal(backerReads, 0);
});

test("rows carry description, boosts, distinct backers, last activity and the pill", async () => {
  const { status, body } = await get("/api/me/hearths");
  assert.equal(status, 200);
  const by = new Map(body.data.map((r) => [r.slug, r]));
  assert.deepEqual([...by.keys()].sort(), ["mine", "pend", "theirs"]);
  const mine = by.get("mine")!;
  assert.deepEqual([mine.description, mine.boosts, mine.backers, mine.last_activity, mine.pill.label], ["My open-source tools", 2, 2, "2026-11-13", "lit"]);
  const theirs = by.get("theirs")!;
  assert.deepEqual([theirs.boosts, theirs.backers, theirs.last_activity, theirs.pill.label], [2, 2, "2026-11-21", "tokenized"]);
  const pend = by.get("pend")!;
  assert.deepEqual([pend.boosts, pend.backers, pend.last_activity, pend.pill.label], [0, 0, "2026-11-03", "pending"]);
});

test("counts come from ONE hearth_backers read beside the person's own backings, not one per row", async () => {
  await get("/api/me/hearths");
  // One read for the person's own backings (which Hearths are theirs), one for the counts.
  assert.equal(backerReads, 2);
});

test("?role= filters on the server; meta.counts counts every role", async () => {
  const { body } = await get("/api/me/hearths?role=backer");
  assert.deepEqual(body.data.map((r) => r.slug), ["theirs"]);
  assert.deepEqual(body.meta.counts, { all: 3, owner: 2, backer: 1, team: 0 });
  assert.deepEqual(body.meta.query, { role: "backer", sort: "activity", q: "" });
});

test("?q= searches name and description, trimmed, and the counts follow it", async () => {
  const { body } = await get("/api/me/hearths?q=%20%20MUSIC%20");
  assert.deepEqual(body.data.map((r) => r.slug), ["theirs"]);
  assert.deepEqual(body.meta.counts, { all: 1, owner: 0, backer: 1, team: 0 });
  assert.deepEqual(body.meta.query, { role: "all", sort: "activity", q: "MUSIC" });
});

test("?q=% is a literal percent sign, not a wildcard", async () => {
  const { body } = await get("/api/me/hearths?q=%25");
  assert.deepEqual(body.data, []);
  assert.deepEqual(body.meta.counts, { all: 0, owner: 0, backer: 0, team: 0 });
});

test("?sort= orders by last activity (default) or name", async () => {
  assert.deepEqual((await get("/api/me/hearths")).body.data.map((r) => r.slug), ["theirs", "mine", "pend"]);
  assert.deepEqual((await get("/api/me/hearths?sort=name")).body.data.map((r) => r.slug), ["mine", "pend", "theirs"]);
});

test("red control: an unknown role, an unknown sort or an over-long search is a 400", async () => {
  assert.equal((await get("/api/me/hearths?role=whale")).status, 400);
  assert.equal((await get("/api/me/hearths?sort=price")).status, 400);
  assert.equal((await get(`/api/me/hearths?q=${"x".repeat(81)}`)).status, 400);
});

test("red control: another person's view holds only their own Hearths", async () => {
  const { body } = await get("/api/me/hearths", OTHER);
  const slugs = body.data.map((r) => r.slug).sort();
  assert.deepEqual(slugs, ["mine", "other", "theirs"]);
  assert.ok(!slugs.includes("pend"), "my pending Hearth is not in their list");
});
