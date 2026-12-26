import { test, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import {
  HEARTH_UPLOAD_LIMIT,
  HEARTH_UPLOAD_WINDOW_MS,
  RESERVE_HEARTH_UPLOAD_FN,
  releaseHearthUpload,
  reserveHearthUpload,
} from "./upload-cap";

const HEARTH = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const NOW = Date.parse("2026-12-03T12:00:00.000Z");

let tables: FakeTables;

// The fake rpc reads Date.now() where the real function reads the database clock.
const at = (ms: number) => mock.timers.setTime(ms);

beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  tables = { hearth_uploads: [] };
  setServiceClientForTests(fakeClient(tables));
});
afterEach(() => mock.timers.reset());

function rpcOnly(rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>) {
  setServiceClientForTests({ from: () => { throw new Error("no table access expected"); }, rpc } as unknown as Parameters<typeof setServiceClientForTests>[0]);
}

test("a Hearth may upload up to the cap in a day, and the next is refused and not counted", async () => {
  for (let i = 0; i < HEARTH_UPLOAD_LIMIT; i++) {
    at(NOW + i);
    const r = await reserveHearthUpload(HEARTH);
    assert.equal(r.ok, true, `upload ${i + 1}`);
  }
  at(NOW + 100);
  const refused = await reserveHearthUpload(HEARTH);
  assert.equal(refused.ok, false);
  // The oldest counted upload (at NOW) leaves the window a day after it was made.
  if (!refused.ok) assert.equal(refused.retryAfterSeconds, Math.ceil((HEARTH_UPLOAD_WINDOW_MS - 100) / 1000));
  assert.equal(tables.hearth_uploads.length, HEARTH_UPLOAD_LIMIT, "the refused upload left no row");
});

test("the cap is per Hearth", async () => {
  for (let i = 0; i < HEARTH_UPLOAD_LIMIT; i++) await reserveHearthUpload(HEARTH);
  assert.equal((await reserveHearthUpload(OTHER)).ok, true);
});

test("uploads older than a day no longer count", async () => {
  for (let i = 0; i < HEARTH_UPLOAD_LIMIT; i++) await reserveHearthUpload(HEARTH);
  at(NOW + HEARTH_UPLOAD_WINDOW_MS - 1);
  assert.equal((await reserveHearthUpload(HEARTH)).ok, false);
  at(NOW + HEARTH_UPLOAD_WINDOW_MS + 1);
  assert.equal((await reserveHearthUpload(HEARTH)).ok, true);
});

test("a released reservation gives the slot back", async () => {
  let last: string | null = null;
  for (let i = 0; i < HEARTH_UPLOAD_LIMIT; i++) {
    const r = await reserveHearthUpload(HEARTH);
    if (r.ok) last = r.id;
  }
  await releaseHearthUpload(last!);
  assert.equal((await reserveHearthUpload(HEARTH)).ok, true);
});

test("one database call with the limit and the window in seconds", async () => {
  const calls: [string, Record<string, unknown>][] = [];
  rpcOnly(async (name, args) => {
    calls.push([name, args]);
    return { data: [{ id: "abc", retry_after_seconds: null }], error: null };
  });
  assert.deepEqual(await reserveHearthUpload(HEARTH), { ok: true, id: "abc" });
  assert.deepEqual(calls, [[RESERVE_HEARTH_UPLOAD_FN, {
    p_hearth_id: HEARTH,
    p_limit: HEARTH_UPLOAD_LIMIT,
    p_window_seconds: HEARTH_UPLOAD_WINDOW_MS / 1000,
  }]]);
});

test("a database error fails closed", async () => {
  rpcOnly(async () => ({ data: null, error: { message: "db down", code: "42883" } }));
  await assert.rejects(reserveHearthUpload(HEARTH), (e: { message?: string }) => e.message === "db down");
});

test("a thrown call fails closed", async () => {
  rpcOnly(async () => { throw new Error("socket closed"); });
  await assert.rejects(reserveHearthUpload(HEARTH), /socket closed/);
});

for (const [name, data] of [
  ["no rows", []],
  ["null data", null],
  ["neither an id nor a retry time", [{ id: null, retry_after_seconds: null }]],
  ["a zero retry time", [{ id: null, retry_after_seconds: 0 }]],
  ["a non-numeric retry time", [{ id: null, retry_after_seconds: "soon" }]],
  ["an empty id", [{ id: "", retry_after_seconds: null }]],
  ["both an id and a retry time", [{ id: "11111111-1111-4111-8111-111111111111", retry_after_seconds: 30 }]],
  ["a retry time sent as a string", [{ id: null, retry_after_seconds: "30" }]],
  ["a bare row, not a table", { id: "11111111-1111-4111-8111-111111111111", retry_after_seconds: null }],
  ["two rows", [{ id: "11111111-1111-4111-8111-111111111111", retry_after_seconds: null }, { id: "22222222-2222-4222-8222-222222222222", retry_after_seconds: null }]],
] as const) {
  test(`a result with ${name} fails closed`, async () => {
    rpcOnly(async () => ({ data, error: null }));
    await assert.rejects(reserveHearthUpload(HEARTH), /invalid result/);
  });
}

test("a refusal carries the database's retry time, rounded up", async () => {
  rpcOnly(async () => ({ data: [{ id: null, retry_after_seconds: 41.2 }], error: null }));
  assert.deepEqual(await reserveHearthUpload(HEARTH), { ok: false, retryAfterSeconds: 42 });
});
