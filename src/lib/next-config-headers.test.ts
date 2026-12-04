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

// Mirrors Next path matching for the two shapes used here: exact paths and a trailing /:path*.
function sourceToRegExp(source: string): RegExp {
  const body = source.replace(/\/:path\*$/, "(?:/.*)?").replace(/:[a-zA-Z]+/g, "[^/]+");
  return new RegExp("^" + body + "$");
}

test("next.config headers() gives every viewer-filtered page private no-store and Vary: Cookie", async () => {
  const rules = await nextConfig.headers!();
  const specific = rules.filter((r) => r.source !== "/:path*");
  for (const p of ["/", "/search", "/lore", "/lore/a", "/lore/b", "/c/some-hearth"]) {
    const hit = specific.filter((r) => sourceToRegExp(r.source).test(p));
    assert.ok(hit.length > 0, `a private rule matches ${p}`);
    const ok = hit.some((r) => {
      const h = Object.fromEntries(r.headers.map((x) => [x.key.toLowerCase(), x.value]));
      return h["cache-control"] === "private, no-store" && /cookie/i.test(h["vary"] ?? "");
    });
    assert.ok(ok, `${p} carries both private headers`);
  }
  // Static assets and API routes must not be swept in.
  for (const p of ["/api/capsules", "/_next/static/x.js", "/favicon.ico"]) {
    assert.equal(specific.filter((r) => sourceToRegExp(r.source).test(p)).length, 0, `${p} not covered`);
  }
});
