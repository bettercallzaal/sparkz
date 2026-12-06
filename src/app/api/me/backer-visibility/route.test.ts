import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = { backer_display: [] };
  setServiceClientForTests(fakeClient(tables));
});

function req(method: "GET" | "POST", body?: unknown, fid?: number) {
  const h = new Headers({ "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (fid) h.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest("https://trysparkz.com/api/me/backer-visibility", {
    method,
    headers: h,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test("signed out is 401 on both", async () => {
  const { GET, POST } = await import("./route");
  assert.equal((await GET(req("GET"))).status, 401);
  assert.equal((await POST(req("POST", { show_as_backer: false }))).status, 401);
  assert.equal(tables.backer_display.length, 0);
});

test("no saved choice reads as on (the default)", async () => {
  const { GET } = await import("./route");
  const json = await (await GET(req("GET", undefined, 19640))).json();
  assert.equal(json.data.show_as_backer, true);
});

test("opting out saves under the session identity and reads back off", async () => {
  const { GET, POST } = await import("./route");
  const res = await POST(req("POST", { show_as_backer: false }, 19640));
  assert.equal(res.status, 200);
  assert.deepEqual(tables.backer_display.map((r) => [r.person_id, r.show_as_backer]), [["fid:19640", false]]);
  assert.equal((await (await GET(req("GET", undefined, 19640))).json()).data.show_as_backer, false);
  // Flipping back updates the same row, no second row.
  await POST(req("POST", { show_as_backer: true }, 19640));
  assert.equal(tables.backer_display.length, 1);
  assert.equal(tables.backer_display[0].show_as_backer, true);
});

test("a person is never named in the body: a typed person_id is ignored", async () => {
  const { POST } = await import("./route");
  await POST(req("POST", { show_as_backer: false, person_id: "fid:1" }, 19640));
  assert.deepEqual(tables.backer_display.map((r) => r.person_id), ["fid:19640"]);
});

test("a non-boolean body is 400", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(req("POST", { show_as_backer: "no" }, 19640))).status, 400);
});
