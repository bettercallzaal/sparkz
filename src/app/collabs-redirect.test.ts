import { test } from "node:test";
import assert from "node:assert/strict";
import nextConfig from "../../next.config";

// ORD-1268: /collabs (double l) sends people to the /colabs page with a permanent redirect.
test("next.config redirects /collabs to /colabs permanently", async () => {
  assert.equal(typeof nextConfig.redirects, "function");
  const redirects = await nextConfig.redirects!();
  const entry = redirects.find((r) => r.source === "/collabs");
  assert.ok(entry, "no redirect entry for /collabs");
  assert.equal(entry.destination, "/colabs");
  assert.equal("permanent" in entry && entry.permanent, true);
});
