import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import {
  HEARTH_UPLOAD_LIMIT,
  HEARTH_UPLOAD_WINDOW_MS,
  releaseHearthUpload,
  reserveHearthUpload,
} from "./upload-cap";

const HEARTH = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const NOW = Date.parse("2026-12-03T12:00:00.000Z");

let tables: FakeTables;

beforeEach(() => {
  tables = { hearth_uploads: [] };
  setServiceClientForTests(fakeClient(tables));
});

test("a Hearth may upload up to the cap in a day, and the next is refused and not counted", async () => {
  for (let i = 0; i < HEARTH_UPLOAD_LIMIT; i++) {
    const r = await reserveHearthUpload(HEARTH, NOW + i);
    assert.equal(r.ok, true, `upload ${i + 1}`);
  }
  assert.deepEqual(await reserveHearthUpload(HEARTH, NOW + 100), { ok: false });
  assert.equal(tables.hearth_uploads.length, HEARTH_UPLOAD_LIMIT, "the refused upload left no row");
});

test("the cap is per Hearth", async () => {
  for (let i = 0; i < HEARTH_UPLOAD_LIMIT; i++) await reserveHearthUpload(HEARTH, NOW);
  assert.equal((await reserveHearthUpload(OTHER, NOW)).ok, true);
});

test("uploads older than a day no longer count", async () => {
  for (let i = 0; i < HEARTH_UPLOAD_LIMIT; i++) await reserveHearthUpload(HEARTH, NOW);
  assert.equal((await reserveHearthUpload(HEARTH, NOW + HEARTH_UPLOAD_WINDOW_MS - 1)).ok, false);
  assert.equal((await reserveHearthUpload(HEARTH, NOW + HEARTH_UPLOAD_WINDOW_MS + 1)).ok, true);
});

test("a released reservation gives the slot back", async () => {
  let last: string | null = null;
  for (let i = 0; i < HEARTH_UPLOAD_LIMIT; i++) {
    const r = await reserveHearthUpload(HEARTH, NOW);
    if (r.ok) last = r.id;
  }
  await releaseHearthUpload(last!);
  assert.equal((await reserveHearthUpload(HEARTH, NOW)).ok, true);
});

test("a database error fails closed", async () => {
  setServiceClientForTests({
    from: () => ({
      insert: () => ({ select: () => ({ single: async () => ({ data: null, error: { message: "db down" } }) }) }),
    }),
  } as unknown as Parameters<typeof setServiceClientForTests>[0]);
  await assert.rejects(reserveHearthUpload(HEARTH, NOW), (e: { message?: string }) => e.message === "db down");
});
