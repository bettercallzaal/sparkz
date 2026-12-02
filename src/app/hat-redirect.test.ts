import { test } from "node:test";
import assert from "node:assert/strict";
import nextConfig, { HAT_CLAIM_URL, HAT_PATHS } from "../../next.config";

// ORD-1226: /hat, /alpha-hat and /c/sparkz/hat forward to the hat claim page with a
// temporary (307) redirect, keeping both query values.
test("hat paths redirect temporarily to the claim URL", async () => {
  const redirects = await nextConfig.redirects!();
  for (const path of ["/hat", "/alpha-hat", "/c/sparkz/hat"]) {
    const r = redirects.find((x) => x.source === path);
    assert.ok(r, `no redirect for ${path}`);
    assert.equal(r.destination, HAT_CLAIM_URL);
    assert.equal("permanent" in r && r.permanent, false);
  }
  assert.deepEqual(HAT_PATHS, ["/hat", "/alpha-hat", "/c/sparkz/hat"]);
});

test("claim URL carries the exact claim and hatter values", () => {
  const u = new URL(HAT_CLAIM_URL);
  assert.equal(u.origin, "https://zao-hats.vercel.app");
  assert.equal(
    u.searchParams.get("claim"),
    "0x000000e200010001001000010001000000000000000000000000000000000000",
  );
  assert.equal(u.searchParams.get("hatter"), "0xF1Ad833601Fc47dF4A741ca0CE0E0F98582629Ff");
});
