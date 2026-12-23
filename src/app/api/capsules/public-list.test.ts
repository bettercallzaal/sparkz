import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";

// The public Hearth list sends only allowlisted metadata (lib/sanitize.ts); the operator's
// audit notes reach the admin /audit page through the admin-only ?review=all list.
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const ADMIN = 19640; // in ADMIN_FIDS

let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = {
    hearths: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        slug: "sparkz",
        type: "oss",
        name: "sparkz",
        owner_wallet: "0x1234567890123456789012345678901234567890",
        created_at: "2026-12-01T00:00:00.000Z",
        metadata: {
          entry_point: "oss",
          repo_url: "https://github.com/bettercallzaal/sparkz",
          repo_owner: "bettercallzaal",
          repo_name: "sparkz",
          stars: 4,
          contributors: [{ login: "zaal", contributions: 3 }],
          audit_result: { gates: { earn: "pass" }, security_reviewed: true, notes: "operator notes" },
          owner_email: "private@example.com",
          ip_hash: "private-hash",
        },
      },
    ],
    blocks: [],
  };
  setServiceClientForTests(fakeClient(tables));
});

function get(path: string, fid?: number) {
  const h = new Headers();
  if (fid) h.set("cookie", `${SESSION_COOKIE}=${mintSession(fid)}`);
  return new NextRequest(`https://trysparkz.com${path}`, { headers: h });
}

test("the public list drops repo facts (the repo may be private), audit notes and private keys", async () => {
  const { GET } = await import("./route");
  const res = await GET(get("/api/capsules"));
  assert.equal(res.status, 200);
  const [h] = (await res.json()).data;
  assert.equal(h.metadata.stars, 4);
  for (const key of ["repo_url", "repo_owner", "repo_name", "contributors", "entry_point", "audit_result"]) {
    assert.equal(key in h.metadata, false, key);
  }
  assert.equal("owner_email" in h.metadata, false);
  assert.equal("ip_hash" in h.metadata, false);
  assert.equal("owner_wallet" in h, false);
});

test("the admin list the /audit page reads still has the audit notes", async () => {
  const { GET } = await import("./route");
  const res = await GET(get("/api/capsules?review=all", ADMIN));
  assert.equal(res.status, 200);
  const [h] = (await res.json()).data;
  assert.equal(h.metadata.audit_result.notes, "operator notes");
  assert.equal(h.metadata.repo_url, "https://github.com/bettercallzaal/sparkz");
  assert.equal(h.metadata.contributors.length, 1);
});

test("the admin list is refused without an admin session", async () => {
  const { GET } = await import("./route");
  assert.equal((await GET(get("/api/capsules?review=all"))).status, 401);
});

test("the /audit page reads the admin list", () => {
  const src = readFileSync(new URL("../../audit/page.tsx", import.meta.url), "utf8");
  assert.match(src, /api<Hearth\[\]>\("\/api\/capsules\?review=all"\)/);
  // After signing in, the page loads the list again instead of staying empty.
  assert.match(src, /onSignedIn=\{\(\) => \{[^}]*void load\(\);/);
});

test("the /audit page says the list is empty only after it loaded", () => {
  const src = readFileSync(new URL("../../audit/page.tsx", import.meta.url), "utf8");
  // Signed out, refused or a server error must not read as "there are no candidates".
  assert.match(src, /\{loaded && hearths\.length === 0 && \(/);
  assert.match(src, /setHearths\([^\n]*\);\s*setLoaded\(true\);/);
  assert.match(src, /catch \(e\) \{\s*setLoaded\(false\);/);
});
