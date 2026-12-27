import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isProjectHearth } from "./partner-songchainn";
import { loadPublicHearths, loadPublicHearthsResult, readPublicHearths } from "./public-hearths";
import { PUBLIC_REVIEW_FILTER } from "./sanitize";

const quiet = <T>(fn: () => Promise<T>): Promise<T> => {
  const original = console.error;
  console.error = () => {};
  return fn().finally(() => {
    console.error = original;
  });
};

test("an empty read is ok with no Hearths", async () => {
  const res = await loadPublicHearthsResult(async () => ({ data: [], error: null }));
  assert.deepEqual(res, { status: "ok", hearths: [] });
});

test("a query error is unavailable, not empty", async () => {
  const res = await quiet(() => loadPublicHearthsResult(async () => ({ data: null, error: { message: "down" } })));
  assert.deepEqual(res, { status: "unavailable", hearths: [] });
});

test("a thrown read is unavailable, not empty", async () => {
  const res = await quiet(() =>
    loadPublicHearthsResult(async () => {
      throw new Error("no database");
    }),
  );
  assert.deepEqual(res, { status: "unavailable", hearths: [] });
});

test("rows come back through the public field list", async () => {
  const res = await loadPublicHearthsResult(async () => ({
    data: [
      {
        id: "1",
        slug: "sparkz",
        name: "Sparkz",
        owner_wallet: "0x1234567890123456789012345678901234567890",
        metadata: { review: "approved", owner_email: "a@example.com", other: "x" },
        extra_column: "x",
      },
    ],
    error: null,
  }));
  assert.equal(res.status, "ok");
  assert.deepEqual(res.hearths, [{ id: "1", slug: "sparkz", name: "Sparkz", metadata: { review: "approved" } }]);
});

test("the list wrapper is empty when the read is unavailable", async () => {
  const list = await quiet(() => loadPublicHearths(undefined, async () => ({ data: null, error: { message: "down" } })));
  assert.deepEqual(list, []);
});

test("the llms.txt and home read applies PUBLIC_REVIEW_FILTER to the hearths table", async () => {
  const calls: { table: string; method: string; args: unknown[] }[] = [];
  const chain: Record<string, unknown> = { then: (res: (v: unknown) => unknown) => res({ data: [], error: null }) };
  for (const method of ["select", "or", "order"]) {
    chain[method] = (...args: unknown[]) => {
      calls.push({ table: "hearths", method, args });
      return chain;
    };
  }
  await readPublicHearths({ from: () => chain } as never);
  const or = calls.filter((c) => c.method === "or");
  assert.equal(or.length, 1);
  assert.deepEqual(or[0].args, [PUBLIC_REVIEW_FILTER]);
});

test("Home's list leaves out SONGCHAINN's musicians by their stored mark, which is not sent out", async () => {
  const rows = [
    { id: "1", slug: "songchainn", name: "SONGCHAINN", metadata: {} },
    { id: "2", slug: "zabal", name: "ZABAL", metadata: null },
    { id: "3", slug: "a-musician", name: "A musician", metadata: { partner: "songchainn" } },
  ];
  const read = async () => ({ data: rows, error: null });
  assert.deepEqual((await loadPublicHearthsResult(read, undefined, isProjectHearth)).hearths.map((h) => h.slug), ["songchainn", "zabal"]);
  // Without the rule everybody is there: search, the sitemap and llms.txt keep the musicians.
  assert.equal((await loadPublicHearthsResult(read)).hearths.length, 3);
});

test("a Hearth another partner opened is still a project", () => {
  assert.equal(isProjectHearth({ slug: "x", metadata: { partner: "other-app" } }), true);
  assert.equal(isProjectHearth({ slug: "x" }), true);
});

test("Home, the checklist and the drifting pictures all use the one rule", () => {
  for (const f of ["page.tsx", "hearths/page.tsx", "_components/HearthDrift.tsx"]) {
    assert.match(readFileSync(join(process.cwd(), "src", "app", f), "utf8"), /isProjectHearth[()]/, f);
  }
});
