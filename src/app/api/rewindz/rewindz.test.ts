import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient } from "@/lib/db/fake-client";
import { parseRewindzPeriod } from "@/lib/rewindz";

const KEY = "test-only-session-secret-0123456789abcdef";
const ME = 501;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  setServiceClientForTests(fakeClient({
    hearths: [
      { id: "public", created_at: "2026-02-03T00:00:00Z", metadata: {} },
      { id: "pending", created_at: "2026-02-04T00:00:00Z", metadata: { review: "pending" } },
      { id: "older-public", created_at: "2025-11-01T00:00:00Z", metadata: { review: "approved" } },
    ],
    hearth_backers: [
      { id: "b1", hearth_id: "public", backer_id: `fid:${ME}`, kind: "boost", created_at: "2026-02-03T00:00:00Z" },
      { id: "b2", hearth_id: "public", backer_id: `fid:${ME}`, kind: "boost", created_at: "2026-02-03T00:00:00Z" },
      { id: "b3", hearth_id: "other", backer_id: "fid:777", kind: "boost", created_at: "2026-02-04T00:00:00Z" },
      { id: "b4", hearth_id: "pending", backer_id: "fid:777", kind: "boost", created_at: "2026-02-05T00:00:00Z" },
      { id: "b5", hearth_id: "older-public", backer_id: "fid:777", kind: "boost", created_at: "2026-02-06T00:00:00Z" },
    ],
    contribution_records: [
      { id: "pr1", merged_at: "2026-02-04T00:00:00Z" },
      { id: "pr-old", merged_at: "2025-12-31T00:00:00Z" },
    ],
  }));
});

function req(path: string, fid?: number) {
  const headers = new Headers();
  if (fid) headers.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest(`https://trysparkz.com${path}`, { headers });
}

test("periods cover year/month bounds and reject unsupported periods", () => {
  assert.deepEqual(parseRewindzPeriod("2026-12"), { start: "2026-12-01", end: "2027-01-01", label: "Your December 2026 Rewindz" });
  assert.equal(parseRewindzPeriod("2025"), null);
  assert.equal(parseRewindzPeriod("2026-13"), null);
});

test("guest community recap contains only public aggregate data", async () => {
  const { GET } = await import("./route");
  const res = await GET(req("/api/rewindz?period=2026-02"));
  assert.equal(res.status, 200);
  // b1, b2 (public, this period) and b5 (public Hearth from an earlier period) count;
  // b3 (missing Hearth) and b4 (pending Hearth) do not.
  assert.deepEqual((await res.json()).community, { hearths: 1, boosts: 3, mergedPullRequests: 1 });
});

test("personal endpoint returns 401 before attempting any private database read", async () => {
  setServiceClientForTests(null);
  const { GET } = await import("./me/route");
  const res = await GET(req("/api/rewindz/me"));
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error, "Sign in to see your Rewindz");
});

test("signed-in recap is scoped to the verified session and reports honest activity cards", async () => {
  const { GET } = await import("./me/route");
  const res = await GET(req("/api/rewindz/me?period=2026-02", ME));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.cards, [
    { title: "Boosts sent", value: 2, detail: "Your support in this period" },
    { title: "Hearths supported", value: 1, detail: "Different Hearths you backed" },
    { title: "Days you showed up", value: 1, detail: "Days you sent a boost" },
  ]);
  assert.equal(JSON.stringify(body).includes(`fid:${ME}`), false);
});
