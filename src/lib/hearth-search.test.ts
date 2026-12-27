import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { createQueryClient, type Exec } from "@/lib/db/query";
import { containsPattern, searchHearths, searchQuerySchema, SEARCH_MAX } from "@/lib/hearth-search";

const hearth = (id: string, name: string, bio: string | null, metadata: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  id,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  name,
  bio,
  type: "creator",
  status: "spark",
  owner_fid: null,
  owner_wallet: null,
  metadata,
  economic_config: {},
  created_at: `2026-11-${id.padStart(2, "0")}T00:00:00.000Z`,
  ...extra,
});

let tables: FakeTables;

beforeEach(() => {
  tables = {
    hearths: [
      hearth("1", "COC Concertz", "Live shows for the ZAO"),
      hearth("2", "ZAO Festivals", "Festivals, run by the community"),
      hearth("3", "Pending Project", "a concert series", { review: "pending" }),
      hearth("4", "Rejected Concert", null, { review: "rejected" }),
      hearth("5", "100% Real", "literal percent sign"),
      hearth("6", "Blocked Concerts", "owned by someone blocked", {}, { owner_fid: 9000 }),
      hearth("7", "Approved Concert", "secret owner", { review: "approved", owner_email: "owner@example.com" }),
    ],
  };
  setServiceClientForTests(fakeClient(tables));
});

after(() => setServiceClientForTests(null));

test("query validation: trims, refuses empty and over-long, accepts the cap", () => {
  assert.equal(searchQuerySchema.parse("  zao  "), "zao");
  assert.equal(searchQuerySchema.safeParse("").success, false);
  assert.equal(searchQuerySchema.safeParse("   ").success, false);
  assert.equal(searchQuerySchema.safeParse("x".repeat(SEARCH_MAX)).success, true);
  assert.equal(searchQuerySchema.safeParse("x".repeat(SEARCH_MAX + 1)).success, false);
  assert.equal(searchQuerySchema.safeParse(42).success, false);
});

test("pattern escaping: % _ and backslash match themselves, * is dropped", () => {
  assert.equal(containsPattern("zao"), "%zao%");
  assert.equal(containsPattern("100%"), "%100\\%%");
  assert.equal(containsPattern("a_b"), "%a\\_b%");
  assert.equal(containsPattern("a\\b"), "%a\\\\b%");
  assert.equal(containsPattern("a*b"), "%ab%");
});

test("matches name and bio case-insensitively, newest first, no duplicates", async () => {
  const names = (await searchHearths("CONCERT", new Set())).map((h) => h.name);
  // COC Concertz (name), Approved Concert (name); Blocked Concerts too with no blocks.
  assert.deepEqual(names, ["Approved Concert", "Blocked Concerts", "COC Concertz"]);
  const both = await searchHearths("zao", new Set());
  assert.deepEqual(both.map((h) => h.name), ["ZAO Festivals", "COC Concertz"]);
});

test("pending and rejected (non-public) Hearths are excluded", async () => {
  const names = (await searchHearths("concert", new Set())).map((h) => h.name);
  assert.ok(!names.includes("Pending Project"));
  assert.ok(!names.includes("Rejected Concert"));
});

test("Hearths owned by someone the viewer blocked are excluded", async () => {
  const names = (await searchHearths("concert", new Set(["fid:9000"]))).map((h) => h.name);
  assert.ok(!names.includes("Blocked Concerts"), names.join(","));
});

test("sensitive metadata is stripped from results", async () => {
  const [approved] = await searchHearths("approved", new Set());
  assert.equal((approved.metadata as Record<string, unknown>).owner_email, undefined);
});

test("a literal % only matches a literal %", async () => {
  assert.deepEqual((await searchHearths("100%", new Set())).map((h) => h.name), ["100% Real"]);
  assert.deepEqual(await searchHearths("%", new Set()).then((r) => r.map((h) => h.name)), ["100% Real"]);
  assert.deepEqual(await searchHearths("_", new Set()), []);
});

test("no match and a pattern that reduces to nothing return an empty list", async () => {
  assert.deepEqual(await searchHearths("nothing-like-this", new Set()), []);
  assert.deepEqual(await searchHearths("***", new Set()), []);
});

test("Neon builder: user text is a bind parameter, never in the SQL", async () => {
  const calls: { text: string; params: unknown[] }[] = [];
  const exec: Exec = async (text, params) => {
    calls.push({ text, params });
    return { rows: [], rowCount: 0 };
  };
  setServiceClientForTests(createQueryClient(exec));
  const evil = "x'; drop table hearths; --";
  assert.deepEqual(await searchHearths(evil, new Set()), []);
  assert.equal(calls.length, 2);
  for (const c of calls) {
    assert.ok(!c.text.includes("drop table"), c.text);
    assert.match(c.text, /ILIKE \$\d+/);
    assert.match(c.text, /"metadata"->>'review' IS NULL OR "metadata"->>'review' = \$\d+/);
    assert.ok(c.params.includes(`%${evil}%`));
  }
  assert.match(calls[0].text, /"name" ILIKE/);
  assert.match(calls[1].text, /"bio" ILIKE/);
});

test("a failed read is an error, not an empty result", async () => {
  const exec: Exec = async () => {
    throw new Error("connection refused");
  };
  setServiceClientForTests(createQueryClient(exec));
  await assert.rejects(searchHearths("zao", new Set()), /hearth search/);
});

test("the row still named ZAO DEVZ is found by its new name, once, and only while public", async () => {
  const old = (metadata: Record<string, unknown> = {}) => hearth("8", "ZAO DEVZ", "The old bio.", metadata);
  const find = async (q: string) => (await searchHearths(q, new Set())).filter((h) => h.slug === "zao-devz").map((h) => h.name);
  tables.hearths.push(old());
  for (const q of ["creatorz", "ZAO CreatorZ", "zao"]) assert.deepEqual(await find(q), ["ZAO CreatorZ"], q);
  tables.hearths[tables.hearths.length - 1] = old({ review: "pending" });
  assert.deepEqual(await find("creatorz"), []);
});
