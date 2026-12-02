import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { LIFECYCLES, hearthVisibility, isListedHearth, isPublicData, lifecycleOf } from "./hearth-lifecycle";

const row = (lifecycle: unknown, review?: unknown) => ({ lifecycle, metadata: review === undefined ? {} : { review } });

test("a stored state wins over the review flag", () => {
  for (const state of LIFECYCLES) assert.equal(lifecycleOf(row(state, "approved")), state);
});

test("an unknown stored state is a draft", () => {
  assert.equal(lifecycleOf(row("maybe")), "draft");
  assert.equal(lifecycleOf(row("")), "draft");
});

test("with no stored state the review flag answers", () => {
  assert.equal(lifecycleOf({ metadata: {} }), "approved");
  assert.equal(lifecycleOf({ metadata: null }), "approved");
  assert.equal(lifecycleOf({ metadata: { review: "approved" } }), "approved");
  assert.equal(lifecycleOf({ lifecycle: null, metadata: { review: "pending" } }), "draft");
  assert.equal(lifecycleOf({ metadata: { review: "rejected" } }), "draft");
  assert.equal(lifecycleOf({ metadata: { review: "maybe" } }), "draft");
});

test("approved is public everywhere", () => {
  const v = hearthVisibility(row("approved"));
  assert.deepEqual(
    [v.page, v.preview, v.data, v.listed, v.indexable, v.banner],
    [true, true, true, true, true, null],
  );
});

test("proposed is readable and previewable, not listed, not indexed, no public data", () => {
  const v = hearthVisibility(row("proposed"));
  assert.deepEqual(
    [v.page, v.preview, v.data, v.listed, v.indexable, v.banner],
    [true, true, false, false, false, "vote"],
  );
  assert.equal(isListedHearth(row("proposed")), false);
  assert.equal(isPublicData(row("proposed")), false);
});

test("draft, not passed and withdrawn are hidden from the public in every way", () => {
  for (const state of ["draft", "not_passed", "withdrawn"]) {
    for (const viewer of [null, { manager: false }]) {
      const v = hearthVisibility(row(state), viewer);
      assert.deepEqual([v.page, v.preview, v.data, v.listed, v.indexable, v.banner], [false, false, false, false, false, null], state);
    }
  }
});

test("a manager reads a hidden Hearth, but its preview stays generic and it stays unlisted", () => {
  for (const state of ["draft", "proposed", "not_passed", "withdrawn"]) {
    const v = hearthVisibility(row(state), { manager: true });
    assert.equal(v.page, true, state);
    assert.equal(v.data, true, state);
    assert.equal(v.listed, false, state);
    assert.equal(v.indexable, false, state);
  }
  assert.equal(hearthVisibility(row("draft"), { manager: true }).preview, false);
});

// Every file that reads hearths must send public reads through the lifecycle rule, or be on
// this list with the reason it is not public. A new file that reads hearths fails here until
// it does one or the other.
const GATED = /hearth-lifecycle|hearth-visibility|public-hearths/;
const NOT_PUBLIC: Record<string, string> = {
  "src/app/api/account/delete/route.ts": "signed-in owner",
  "src/app/api/admin/claim-hearth/route.ts": "admin",
  "src/app/api/admin/seed-zao/route.ts": "admin",
  "src/app/api/audit/route.ts": "admin",
  "src/app/api/blocks/route.ts": "signed-in viewer",
  "src/app/api/capsules/add-repo/route.ts": "owner",
  "src/app/api/capsules/approve/route.ts": "admin",
  "src/app/api/capsules/create-spark/route.ts": "admin",
  "src/app/api/capsules/link-empire/route.ts": "owner",
  "src/app/api/capsules/link-farcaster/route.ts": "owner",
  "src/app/api/capsules/media-kit/route.ts": "admin",
  "src/app/api/capsules/update/route.ts": "owner",
  "src/app/api/capsules/visibility/route.ts": "owner",
  "src/app/api/empire/deploy/code/route.ts": "owner",
  "src/app/api/empire/deploy/route.ts": "owner",
  "src/app/api/empire/register-token/release/route.ts": "owner",
  "src/app/api/empire/register-token/route.ts": "owner",
  "src/app/api/empire/token-config/route.ts": "owner",
  "src/app/api/empire/token-pending/route.ts": "owner",
  "src/app/api/me/activity/route.ts": "signed-in viewer's own Hearths",
  "src/app/api/me/hearths/route.ts": "signed-in viewer's own Hearths",
  "src/app/api/partners/songchainn/hearths/route.ts": "partner token",
  "src/app/api/partners/songchainn/sparks/route.ts": "partner token",
  "src/app/api/reports/route.ts": "signed-in viewer, admin",
  "src/app/api/signals/route.ts": "admin or agent",
  "src/app/api/webhooks/github/route.ts": "signed webhook",
  "src/app/c/[slug]/settings/page.tsx": "owner",
  "src/lib/adapters/signal-source/farcaster.ts": "server job",
  "src/lib/auth.ts": "owner check",
  "src/lib/brand-audit/import.ts": "admin import",
  "src/lib/empire/import.ts": "admin import",
  "src/lib/poidh/owner-wallets.ts": "server job",
  "src/lib/rate-limit.ts": "server counts",
};

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

test("every file that reads hearths uses the lifecycle rule or is listed as not public", () => {
  const files = walk("src").map((p) => p.split("\\").join("/"));
  const ungated: string[] = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    if (!/from\(\s*["']hearths["']\s*\)/.test(src)) continue;
    if (GATED.test(src) || f in NOT_PUBLIC) continue;
    ungated.push(f);
  }
  assert.deepEqual(ungated, []);
});

test("the routes that read a Hearth by slug or id for the public are gated, not just listed", () => {
  for (const f of [
    "src/app/c/[slug]/page.tsx",
    "src/app/api/og/route.tsx",
    "src/app/api/sparks/route.ts",
    "src/app/api/backers/route.ts",
    "src/app/api/boost/route.ts",
    "src/app/api/team/route.ts",
  ]) {
    assert.match(readFileSync(f, "utf8"), /hearthVisibility|isPublicData|canViewHearth/, f);
  }
  assert.match(readFileSync("src/app/c/[slug]/page.tsx", "utf8").split("export default")[0], /hearthVisibility/, "generateMetadata");
});
