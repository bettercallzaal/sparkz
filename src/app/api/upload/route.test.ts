import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { HEARTH_UPLOAD_LIMIT } from "@/lib/upload-cap";
import { PNG_WITH_GPS } from "@/lib/image-fixtures";

// /api/upload caps a Hearth's picture uploads per rolling day (lib/upload-cap.ts).
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const OWNER = 424242; // a signed-in non-admin who owns the Hearth
const ADMIN = 19640; // in ADMIN_FIDS
const HEARTH = "11111111-1111-4111-8111-111111111111";
const PNG = PNG_WITH_GPS(); // a whole picture: the route refuses one it cannot read through

let tables: FakeTables;
let stored: string[];
let storageFails: boolean;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  delete process.env.SPARKZ_DB; // the Supabase storage path, modelled below
  tables = { hearths: [{ id: HEARTH, slug: "h", owner_fid: OWNER, owner_wallet: null }], hearth_uploads: [] };
  stored = [];
  storageFails = false;
  setServiceClientForTests({
    ...fakeClient(tables),
    storage: {
      from: () => ({
        upload: async (key: string) => {
          if (storageFails) return { error: { message: "storage down" } };
          stored.push(key);
          return { error: null };
        },
        getPublicUrl: (key: string) => ({ data: { publicUrl: `https://storage.example/${key}` } }),
      }),
    },
  });
});

function upload(fid: number, file: File = new File([PNG], "a.png", { type: "image/png" })) {
  const form = new FormData();
  form.set("hearth_id", HEARTH);
  form.set("file", file);
  const h = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  h.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest("https://trysparkz.com/api/upload", { method: "POST", headers: h, body: form });
}

test("the owner can upload up to the daily cap; the next upload is 429 and stores nothing", async () => {
  const { POST } = await import("./route");
  for (let i = 0; i < HEARTH_UPLOAD_LIMIT; i++) {
    assert.equal((await POST(upload(OWNER))).status, 201, `upload ${i + 1}`);
  }
  const res = await POST(upload(OWNER));
  assert.equal(res.status, 429);
  assert.match((await res.json()).error, /reached its 10 uploads in a day\. Try again in about 24 hours/);
  assert.ok(Number(res.headers.get("retry-after")) > 0);
  assert.equal(stored.length, HEARTH_UPLOAD_LIMIT);
  assert.equal(tables.hearth_uploads.length, HEARTH_UPLOAD_LIMIT);
});

test("a rejected file does not use up the day", async () => {
  const { POST } = await import("./route");
  const notPng = new File([new Uint8Array(16)], "a.png", { type: "image/png" });
  assert.equal((await POST(upload(OWNER, notPng))).status, 400);
  assert.equal(tables.hearth_uploads.length, 0);
});

test("a failed store gives the slot back", async () => {
  const { POST } = await import("./route");
  storageFails = true;
  assert.equal((await POST(upload(OWNER))).status, 500);
  assert.equal(tables.hearth_uploads.length, 0);
});

test("a failed reservation call is 500 and stores nothing", async () => {
  const { POST } = await import("./route");
  const base = fakeClient(tables);
  setServiceClientForTests({
    ...base,
    rpc: async (name: string, args: Record<string, unknown>) =>
      name === "reserve_hearth_upload" ? { data: null, error: { message: "db down", code: "08006" } } : base.rpc(name, args),
    storage: {
      from: () => ({
        upload: async (key: string) => { stored.push(key); return { error: null }; },
        getPublicUrl: (key: string) => ({ data: { publicUrl: `https://storage.example/${key}` } }),
      }),
    },
  });
  const oldError = console.error;
  console.error = (() => {}) as typeof console.error;
  try {
    assert.equal((await POST(upload(OWNER))).status, 500);
  } finally {
    console.error = oldError;
  }
  assert.equal(stored.length, 0);
  assert.equal(tables.hearth_uploads.length, 0);
});

test("a signed-in non-owner is refused before anything is counted or stored", async () => {
  const { POST } = await import("./route");
  const res = await POST(upload(777777));
  assert.ok(res.status === 401 || res.status === 403, `status ${res.status}`);
  assert.equal(tables.hearth_uploads.length, 0);
  assert.equal(stored.length, 0);
});

test("an admin uploading to a Hearth is not capped", async () => {
  const { POST } = await import("./route");
  for (let i = 0; i < HEARTH_UPLOAD_LIMIT; i++) await POST(upload(OWNER));
  assert.equal((await POST(upload(ADMIN))).status, 201);
  assert.equal(tables.hearth_uploads.length, HEARTH_UPLOAD_LIMIT);
});
