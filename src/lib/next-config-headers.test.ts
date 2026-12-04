import { test } from "node:test";
import assert from "node:assert/strict";
import nextConfig from "../../next.config";

// Config-level check only: this proves next.config.ts declares the private headers for the
// Hearth page. It does not prove the served response carries them (not checked live).
test("next.config headers() covers /c/:slug with private no-store and Vary: Cookie", async () => {
  const rules = await nextConfig.headers!();
  const rule = rules.find((r) => r.source === "/c/:slug");
  assert.ok(rule, "a rule with source /c/:slug exists");
  // Next turns :slug into one path segment; mirror that for a concrete Hearth URL.
  const re = new RegExp("^" + rule.source.replace(/:[a-zA-Z]+/g, "[^/]+") + "$");
  assert.ok(re.test("/c/some-hearth"));
  assert.ok(!re.test("/c/some-hearth/extra"));
  const h = Object.fromEntries(rule.headers.map((x) => [x.key.toLowerCase(), x.value]));
  assert.equal(h["cache-control"], "private, no-store");
  assert.match(h["vary"], /cookie/i);
});
