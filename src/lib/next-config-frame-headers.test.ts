import assert from "node:assert/strict";
import test from "node:test";
import nextConfig from "../../next.config";

function matches(source: string, pathname: string): boolean {
  if (source === "/:path*") return pathname.startsWith("/");
  // Named params such as :slug match exactly one path segment; a trailing :path*
  // matches zero or more further segments.
  const wildcard = source.endsWith("/:path*");
  const base = wildcard ? source.slice(0, -"/:path*".length) : source;
  const pattern = base.replace(/:\w+/g, "[^/]+");
  const tail = wildcard ? "(?:/.*)?" : "";
  return new RegExp(`^${pattern}${tail}$`).test(pathname);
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

test("admin pages, sign-in and Hearth settings cannot be framed, while public pages remain frameable", async () => {
  for (const path of ["/admin", "/admin/settings", "/admin/empire/coin", "/admin-sign-in", "/c/example/settings", "/c/my-hearth/settings/extra"]) {
    const headers = await headersFor(path);
    assert.equal(headers["content-security-policy"], "frame-ancestors 'none'", path);
    assert.equal(headers["x-frame-options"], "DENY", path);
  }

  for (const path of ["/", "/profile", "/c/example", "/c/example/hat", "/explore"]) {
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
