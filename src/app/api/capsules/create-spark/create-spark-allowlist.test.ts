import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { canViewHearthReview } from "@/lib/sanitize";

const KEY = "test-only-session-secret-0123456789abcdef";
const ADMIN_FID = 19640;
const OWNER_FID = 424242;
const STRANGER_FID = 31337;
let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = { hearths: [] };
  setServiceClientForTests(fakeClient(tables));
});

function post(body: Record<string, unknown>, fid?: number) {
  const h = new Headers({ "content-type": "application/json", origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (fid) h.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest("https://trysparkz.com/api/capsules/create-spark", {
    method: "POST", headers: h, body: JSON.stringify(body),
  });
}

const validBody = { name: "Test Hearth", type: "creator", owner_fid: ADMIN_FID };

test("non-admin Hearth creation is forbidden before any database access", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(post(validBody, STRANGER_FID))).status, 403);
  assert.equal((tables.hearths as unknown[]).length, 0);
});

test("administrator creates an approved Hearth by default", async () => {
  const { POST } = await import("./route");
  const response = await POST(post(validBody, ADMIN_FID));
  assert.equal(response.status, 201);
  const created = (await response.json()).data;
  assert.equal(created.slug, "test-hearth");
  assert.equal((tables.hearths as { metadata: { review: string } }[])[0].metadata.review, "approved");
});

test("administrator may create a pending Hearth", async () => {
  const { POST } = await import("./route");
  const response = await POST(post({ ...validBody, review: "pending" }, ADMIN_FID));
  assert.equal(response.status, 201);
  assert.equal((tables.hearths as { metadata: { review: string } }[])[0].metadata.review, "pending");
});

test("pending Hearth is hidden from strangers but visible to its owner and an admin", () => {
  const pending = { review: "pending" };
  const stranger = { fid: STRANGER_FID, address: null };
  const owner = { fid: OWNER_FID, address: null };
  const admin = { fid: ADMIN_FID, address: null };
  assert.equal(canViewHearthReview(pending, OWNER_FID, stranger), false);
  assert.equal(canViewHearthReview(pending, OWNER_FID, owner), true);
  assert.equal(canViewHearthReview(pending, OWNER_FID, admin), true);
});

test("red control: the old allow-everyone page policy fails the stranger assertion", () => {
  const pending = { review: "pending" };
  const stranger = { fid: STRANGER_FID, address: null };
  const assertHidden = (policy: typeof canViewHearthReview) =>
    assert.equal(policy(pending, OWNER_FID, stranger), false);
  const oldAllowEveryonePolicy: typeof canViewHearthReview = () => true;
  assert.throws(() => assertHidden(oldAllowEveryonePolicy), assert.AssertionError);
  assertHidden(canViewHearthReview);
});

test("approved Hearth remains public", () => {
  assert.equal(canViewHearthReview({ review: "approved" }, OWNER_FID, null), true);
});
