import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient } from "@/lib/db/fake-client";

const KEY = "test-only-session-secret-0123456789abcdef";
const OWNER_FID = 123;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  setServiceClientForTests(fakeClient({
    hearths: [
      { id: "pending", slug: "pending", name: "Pending", type: "creator", status: "spark", bio: null, metadata: { review: "pending" }, owner_fid: OWNER_FID, created_at: "2026-11-01T00:00:00Z" },
      { id: "approved", slug: "approved", name: "Approved", type: "creator", status: "spark", bio: null, metadata: { review: "approved" }, owner_fid: OWNER_FID, created_at: "2026-11-02T00:00:00Z" },
      { id: "unreviewed", slug: "unreviewed", name: "Unreviewed", type: "creator", status: "spark", bio: null, metadata: { review: null }, owner_fid: OWNER_FID, created_at: "2026-11-03T00:00:00Z" },
    ],
    hearth_backers: [],
  }));
});

function req(fid?: number) {
  const headers = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  if (fid !== undefined) headers.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest(`https://trysparkz.com/api/capsules/by-fid?fid=${OWNER_FID}`, { method: "GET", headers });
}

async function slugs(request: NextRequest) {
  const { GET } = await import("./route");
  const response = await GET(request);
  assert.equal(response.status, 200);
  const body = await response.json();
  return body.data.map((hearth: { slug: string }) => hearth.slug).sort();
}

test("by-fid shows pending Hearth only to its owner", async () => {
  assert.deepEqual(await slugs(req()), ["approved", "unreviewed"]);
  assert.deepEqual(await slugs(req(OWNER_FID)), ["approved", "pending", "unreviewed"]);
  assert.deepEqual(await slugs(req(OWNER_FID + 1)), ["approved", "unreviewed"]);
});
