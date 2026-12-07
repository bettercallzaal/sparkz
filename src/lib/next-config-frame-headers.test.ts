import assert from "node:assert/strict";
import test from "node:test";
import nextConfig from "../../next.config.ts";

function matches(source: string, pathname: string): boolean {
  if (source === "/:path*") return pathname.startsWith("/");
  if (source.endsWith(":path*")) {
    const prefix = source.slice(0, -":path*".length);
    return pathname === prefix.slice(0, -1) || pathname.startsWith(prefix);
  }
  return pathname === source;
}

async function headersFor(pathname: string) {
  const rules = await nextConfig.headers?.();
  assert.ok(rules, "headers config is missing");
  return rules
    .filter((rule) => matches(rule.source, pathname))
    .flatMap((rule) => rule.headers)
    .reduce<Record<string, string>>((result, header) => {
      result[header.key.toLowerCase()] = header.value;
      return result;
    }, {});
}

test("admin pages and sign-in cannot be framed, while public pages remain frameable", async () => {
  for (const path of ["/admin", "/admin/settings", "/admin/empire/coin", "/admin-sign-in"]) {
    const headers = await headersFor(path);
    assert.equal(headers["content-security-policy"], "frame-ancestors 'none'", path);
    assert.equal(headers["x-frame-options"], "DENY", path);
  }

  for (const path of ["/", "/profile", "/c/example/settings", "/explore"]) {
    const headers = await headersFor(path);
    assert.equal(headers["content-security-policy"], undefined, path);
    assert.equal(headers["x-frame-options"], undefined, path);
  }

  // Admin APIs return JSON and have their own session/authorization checks; the page-only
  // frame protection deliberately does not add response headers to API routes.
  const apiHeaders = await headersFor("/api/admin/settings");
  assert.equal(apiHeaders["content-security-policy"], undefined);
  assert.equal(apiHeaders["x-frame-options"], undefined);
});
