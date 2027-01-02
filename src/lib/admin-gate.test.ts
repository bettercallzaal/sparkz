import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintAddressSession, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { ADMIN_SIGN_IN_PATH, adminGateFor, adminGateForCookie, isAdminApiPath, isAdminPagePath } from "@/lib/admin-gate";
import { isAdmin, requireAdmin } from "@/lib/auth";
import { proxy, config } from "@/proxy";

// Admin access hardening. Every /admin page and every admin API route is gated on the
// server: signed out, signed in as a non-admin, and admin, for each one. The walk tests at
// the bottom fail the moment a page or route is added under /admin without the gate.

const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const ADMIN_FID = 19640; // lib/admin-identities.ts
const OTHER_ADMIN_FID = 1057869; // an admin, but not Zaal (the settings route is Zaal only)
const ADMIN_ADDRESS = "0x7234c36a71ec237c2ae7698e8916e0735001e9af";
const STRANGER_FID = 4242;
const STRANGER_ADDRESS = "0x" + "ab".repeat(20);
const ORIGIN = "https://trysparkz.com";

const SRC = fileURLToPath(new URL("../", import.meta.url));
const APP = join(SRC, "app");

// A database that must never be reached by a refused request.
let reads = 0;
const deadDb = {
  from() {
    reads++;
    throw new Error("database reached");
  },
};

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  reads = 0;
  setServiceClientForTests(deadDb);
});
afterEach(() => {
  setServiceClientForTests(null);
  delete process.env.SPARKZ_SESSION_SECRET;
});

type Who = "signed-out" | "stranger" | "stranger-wallet" | "admin" | "admin-wallet" | "other-admin";

function cookieFor(who: Who): string | null {
  switch (who) {
    case "signed-out":
      return null;
    case "stranger":
      return mintSession(STRANGER_FID);
    case "stranger-wallet":
      return mintAddressSession(STRANGER_ADDRESS);
    case "admin":
      return mintSession(ADMIN_FID);
    case "admin-wallet":
      return mintAddressSession(ADMIN_ADDRESS);
    case "other-admin":
      return mintSession(OTHER_ADMIN_FID);
  }
}

function request(path: string, who: Who, method = "GET", body?: unknown, extra: Record<string, string> = {}) {
  const headers = new Headers({ origin: ORIGIN, "sec-fetch-site": "same-origin", ...extra });
  if (body !== undefined) headers.set("content-type", "application/json");
  const c = cookieFor(who);
  if (c) headers.set("cookie", `${SESSION_COOKIE}=${c}`);
  return new NextRequest(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

// Every file whose name, without its extension, is `name` (page.tsx, page.ts, page.js...).
function walk(dir: string, name: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full, name));
    else if (/^[^.]+\.(tsx|ts|jsx|js|mdx)$/.test(entry) && entry.split(".")[0] === name) out.push(full);
  }
  return out;
}

// The URL a page or route file answers on: route groups "(x)" and parallel slots "@x"
// add no segment, "[x]" is filled with a sample value.
function urlOf(file: string): string {
  const parts = relative(APP, file).split(sep).slice(0, -1);
  const segs = parts
    .filter((p) => !(p.startsWith("(") && p.endsWith(")")) && !p.startsWith("@"))
    .map((p) => (p.startsWith("[") ? "sample" : p));
  return "/" + segs.join("/");
}

const ADMIN_PAGES = walk(APP, "page").filter((f) => isAdminPagePath(urlOf(f)));
const ADMIN_API_ROUTES = walk(APP, "route").filter((f) => isAdminApiPath(urlOf(f)) || isAdminPagePath(urlOf(f)));
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;

type Handler = (req: NextRequest) => Promise<Response>;

// Signed out 401, wrong role 403 (FID and wallet), the database untouched, an admin let through.
async function assertHandlerGated(url: string, m: string, call: Handler) {
  const body = ["GET", "HEAD", "DELETE", "OPTIONS"].includes(m) ? undefined : {};
  reads = 0;
  for (const [who, status] of [["signed-out", 401], ["stranger", 403], ["stranger-wallet", 403]] as const) {
    const res = await call(request(url, who, m, body));
    assert.equal(res.status, status, `${m} ${url} ${who}`);
    assert.equal(res.headers.get("cache-control"), "no-store", `${m} ${url} ${who} no-store`);
  }
  assert.equal(reads, 0, `${m} ${url} reached the database before refusing`);
  const admin = (await call(request(url, "admin", m, body))).status;
  assert.ok(admin !== 401 && admin !== 403, `${m} ${url} refused an admin (${admin})`);
}

// ---- the gate itself ----

test("adminGateFor: no session, a non-admin, and each admin identity", () => {
  assert.equal(adminGateFor(null), "signed-out");
  assert.equal(adminGateFor({ fid: STRANGER_FID, address: null }), "not-admin");
  assert.equal(adminGateFor({ fid: null, address: STRANGER_ADDRESS }), "not-admin");
  assert.equal(adminGateFor({ fid: null, address: null, accountId: "11111111-1111-4111-8111-111111111111" }), "not-admin");
  assert.equal(adminGateFor({ fid: ADMIN_FID, address: null }), "admin");
  assert.equal(adminGateFor({ fid: OTHER_ADMIN_FID, address: null }), "admin");
  assert.equal(adminGateFor({ fid: null, address: ADMIN_ADDRESS }), "admin");
});

test("adminGateForCookie (the layout's check): forged, cross-site, stranger, admin", () => {
  assert.equal(adminGateForCookie(undefined, "same-origin"), "signed-out");
  assert.equal(adminGateForCookie("forged.value", "same-origin"), "signed-out");
  const admin = mintSession(ADMIN_FID)!;
  const [payload] = admin.split(".");
  assert.equal(adminGateForCookie(`${payload}.AAAA`, "same-origin"), "signed-out");
  assert.equal(adminGateForCookie(admin, "cross-site"), "signed-out");
  assert.equal(adminGateForCookie(mintSession(STRANGER_FID)!, "same-origin"), "not-admin");
  assert.equal(adminGateForCookie(admin, "same-origin"), "admin");
  assert.equal(adminGateForCookie(admin, null), "admin");
  assert.equal(adminGateForCookie(mintAddressSession(ADMIN_ADDRESS)!, "same-origin"), "admin");
});

test("with no session secret configured nobody is an admin", () => {
  const admin = mintSession(ADMIN_FID)!;
  delete process.env.SPARKZ_SESSION_SECRET;
  assert.equal(adminGateForCookie(admin, "same-origin"), "signed-out");
  assert.equal(proxy(request("/admin", "signed-out")).status, 307);
});

// ---- every /admin page ----

test("there are admin pages to check", () => {
  assert.ok(ADMIN_PAGES.length >= 9, `found ${ADMIN_PAGES.length}`);
});

for (const file of ADMIN_PAGES) {
  const url = urlOf(file);

  test(`page ${url}: signed out is sent to sign in`, () => {
    const variants: Record<string, string>[] = [{}, { rsc: "1" }, { "next-router-prefetch": "1", rsc: "1" }];
    for (const extra of variants) {
      const res = proxy(request(url, "signed-out", "GET", undefined, extra));
      assert.equal(res.status, 307);
      const to = new URL(res.headers.get("location")!);
      assert.equal(to.pathname, ADMIN_SIGN_IN_PATH);
      assert.equal(to.searchParams.get("next"), url);
    }
  });

  test(`page ${url}: a signed-in non-admin gets 404`, () => {
    assert.equal(proxy(request(url, "stranger")).status, 404);
    assert.equal(proxy(request(url, "stranger-wallet")).status, 404);
    assert.equal(proxy(request(url, "stranger", "GET", undefined, { rsc: "1" })).status, 404);
  });

  test(`page ${url}: an admin is let through`, () => {
    for (const who of ["admin", "admin-wallet", "other-admin"] as const) {
      const res = proxy(request(url, who));
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-middleware-next"), "1");
    }
  });

  test(`page ${url}: an admin cookie sent cross-site counts as signed out`, () => {
    const res = proxy(request(url, "admin", "GET", undefined, { "sec-fetch-site": "cross-site" }));
    assert.equal(res.status, 307);
  });
}

// ---- every /api/admin route, through the proxy and through the route's own check ----

test("there are admin API routes to check", () => {
  assert.ok(ADMIN_API_ROUTES.length >= 3, `found ${ADMIN_API_ROUTES.length}`);
});

for (const file of ADMIN_API_ROUTES) {
  const url = urlOf(file);

  test(`api ${url}: proxy says 401 signed out, 403 wrong role, passes an admin`, () => {
    for (const method of ["GET", "POST"]) {
      assert.equal(proxy(request(url, "signed-out", method)).status, 401);
      assert.equal(proxy(request(url, "stranger", method)).status, 403);
      const ok = proxy(request(url, "admin", method));
      assert.equal(ok.headers.get("x-middleware-next"), "1");
      assert.equal(ok.headers.get("cache-control"), "private, no-store");
      assert.equal(proxy(request(url, "signed-out", method)).headers.get("cache-control"), "no-store");
    }
  });

  test(`api ${url}: every handler checks on its own (401, 403, admin passes)`, async () => {
    const mod = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
    const handlers = METHODS.filter((m) => typeof mod[m] === "function");
    assert.ok(handlers.length > 0, `${url} exports no handler`);
    for (const m of handlers) {
      await assertHandlerGated(url, m, mod[m] as Handler);
    }
  });
}

test("api /api/admin/settings stays Zaal only for other admins", async () => {
  const { GET, POST } = await import("@/app/api/admin/settings/route");
  const got = await GET(request("/api/admin/settings", "other-admin"));
  assert.equal(got.status, 403);
  assert.equal(got.headers.get("cache-control"), "no-store");
  const posted = await POST(request("/api/admin/settings", "other-admin", "POST", { testflightUrl: null }));
  assert.equal(posted.status, 403);
  assert.equal(posted.headers.get("cache-control"), "no-store");
  assert.equal(reads, 0);
});

// ---- the admin-only APIs the /admin pages read and write (outside /api/admin) ----

const PAGE_APIS: { path: string; method: "GET" | "POST" | "PATCH"; route: string; body?: unknown }[] = [
  { path: "/api/capsules?review=all", method: "GET", route: "@/app/api/capsules/route" },
  { path: "/api/capsules?review=pending", method: "GET", route: "@/app/api/capsules/route" },
  { path: "/api/capsules", method: "POST", route: "@/app/api/capsules/route", body: {} },
  { path: "/api/capsules/add-repo", method: "POST", route: "@/app/api/capsules/add-repo/route", body: {} },
  { path: "/api/capsules/approve", method: "POST", route: "@/app/api/capsules/approve/route", body: {} },
  { path: "/api/capsules/hat", method: "POST", route: "@/app/api/capsules/hat/route", body: {} },
  { path: "/api/team", method: "GET", route: "@/app/api/team/route" },
  { path: "/api/reports", method: "GET", route: "@/app/api/reports/route" },
  { path: "/api/reports", method: "PATCH", route: "@/app/api/reports/route", body: {} },
];

for (const api of PAGE_APIS) {
  test(`admin page API ${api.method} ${api.path}: 401 signed out, 403 wrong role, admin passes`, async () => {
    const mod = (await import(api.route)) as Record<string, (req: NextRequest) => Promise<Response>>;
    const call = mod[api.method];
    const signedOut = await call(request(api.path, "signed-out", api.method, api.body));
    assert.equal(signedOut.status, 401);
    assert.equal(signedOut.headers.get("cache-control"), "no-store");
    const stranger = await call(request(api.path, "stranger", api.method, api.body));
    assert.equal(stranger.status, 403);
    assert.equal(stranger.headers.get("cache-control"), "no-store");
    assert.equal(reads, 0, "reached the database before refusing");
    const admin = (await call(request(api.path, "admin", api.method, api.body))).status;
    assert.ok(admin !== 401 && admin !== 403, `refused an admin (${admin})`);
  });
}

// ---- walk tests: a new page or route under /admin without the gate fails here ----

test("proxy matcher is wide enough to see every case variant of an admin path", () => {
  assert.equal(config.matcher.length, 1);
  // Next compiles a matcher to a case-sensitive anchored regex; the same here.
  const re = new RegExp("^" + config.matcher[0] + "$");
  for (const p of ["/admin", "/Admin", "/ADMIN/x", "/admin/", "/api/admin", "/API/admin/x", "/api/Admin", "/api/Admin/x"]) {
    assert.ok(re.test(p), `matcher misses ${p}`);
  }
  assert.ok(!re.test("/_next/static/chunk.js"));
});

// Case and trailing-slash variants: each must be refused exactly like the lowercase path.
const PAGE_VARIANTS = ["/Admin", "/ADMIN/x", "/admin/", "/Admin/"];
const API_VARIANTS = ["/API/admin/x", "/api/Admin", "/api/Admin/x", "/api/admin/", "/Api/ADMIN"];

for (const url of PAGE_VARIANTS) {
  test(`page variant ${url}: signed out redirects, non-admin 404, admin passes`, () => {
    assert.equal(proxy(request(url, "signed-out")).status, 307);
    assert.equal(proxy(request(url, "signed-out")).headers.get("cache-control"), "no-store");
    const stranger = proxy(request(url, "stranger"));
    assert.equal(stranger.status, 404);
    assert.equal(stranger.headers.get("cache-control"), "no-store");
    assert.equal(proxy(request(url, "admin")).headers.get("x-middleware-next"), "1");
  });
}

for (const url of API_VARIANTS) {
  test(`api variant ${url}: 401 signed out, 403 non-admin, both no-store`, () => {
    const out = proxy(request(url, "signed-out", "POST", {}));
    assert.equal(out.status, 401);
    assert.equal(out.headers.get("cache-control"), "no-store");
    const stranger = proxy(request(url, "stranger", "POST", {}));
    assert.equal(stranger.status, 403);
    assert.equal(stranger.headers.get("cache-control"), "no-store");
  });
}

test("paths that merely contain admin are not gated", () => {
  for (const p of ["/administrator", "/api/administrator", "/hearths/admin", "/"]) {
    assert.equal(proxy(request(p, "signed-out")).headers.get("x-middleware-next"), "1", p);
  }
});

test("every page that answers on /admin lives under app/admin, behind its layout gate", () => {
  const layout = readFileSync(join(APP, "admin", "layout.tsx"), "utf8");
  assert.match(layout, /adminGateForCookie\(/);
  assert.match(layout, /redirect\(/);
  assert.match(layout, /notFound\(\)/);
  for (const file of [...walk(APP, "page"), ...walk(APP, "layout"), ...walk(APP, "default"), ...walk(APP, "template")]) {
    const url = urlOf(file);
    if (!isAdminPagePath(url)) continue;
    const rel = relative(APP, file).split(sep);
    assert.equal(rel[0], "admin", `${url} is served from ${relative(SRC, file)}, outside app/admin and its gate`);
  }
});

test("no admin layout below app/admin replaces the gate with a route group root", () => {
  // A route group with its own root layout under /admin would skip app/admin/layout.tsx.
  for (const file of walk(join(APP, "admin"), "layout")) {
    const src = readFileSync(file, "utf8");
    assert.doesNotMatch(src, /<html/, `${relative(SRC, file)} is a root layout`);
  }
});

test("every /api/admin route file calls the shared gate", () => {
  for (const file of ADMIN_API_ROUTES) {
    const src = readFileSync(file, "utf8");
    assert.match(src, /requireAdmin\(/, `${relative(SRC, file)} does not call requireAdmin`);
  }
});

test("no server action in app/admin (they would be reachable by POST to any page)", () => {
  const files = [...walk(join(APP, "admin"), "page"), ...walk(join(APP, "admin"), "layout")];
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /["']use server["']/, relative(SRC, file));
  }
});

// The walk's own check works: an ungated handler is caught by the same assertions.
test("the handler check fails on an ungated route", async () => {
  const ungated: Handler = async () => Response.json({ ok: true, data: "secret" });
  await assert.rejects(assertHandlerGated("/api/admin/ungated", "GET", ungated));
  const onlyChecksSession: Handler = async (req) =>
    req.headers.get("cookie") ? Response.json({ ok: true }) : Response.json({ ok: false }, { status: 401 });
  await assert.rejects(assertHandlerGated("/api/admin/half-gated", "POST", onlyChecksSession));
  // And a page outside app/admin answering on /admin would be named by urlOf.
  assert.equal(urlOf(join(APP, "(public)", "admin", "leak", "page.tsx")), "/admin/leak");
  assert.ok(isAdminPagePath("/admin/leak"));
  assert.ok(!isAdminPagePath("/admin-sign-in"));
  assert.ok(!isAdminPagePath("/administrator"));
});

// Every API an /admin page (or an Admin component it renders) calls must be gated: under
// /api/admin (proxy + requireAdmin, checked above), in PAGE_APIS (admin-only, checked
// above for 401/403), or in this reviewed list of routes with their own owner or public
// gate. A new call from an admin page to an unlisted API fails here until it is reviewed.
const REVIEWED_NON_ADMIN_APIS: Record<string, string> = {
  "/api/capsules": "GET without ?review is the public, sanitized list; review=all|pending and POST are in PAGE_APIS",
  "/api/capsules/update": "requireHearthOwner (owner or admin)",
  "/api/empire/deploy": "requireHearthOwner plus the operator-only deploy guard",
  "/api/empire/deploy/code": "requireHearthOwner",
  "/api/empire/register-token": "requireHearthOwner plus isAdmin",
  "/api/empire/token-config": "requireHearthOwner plus isAdmin",
  "/api/empire/token-pending": "requireHearthOwner plus isAdmin",
  "/api/upload": "requireAdmin or requireHearthOwner",
  "/api/auth/me": "reports the caller's own session only",
  "/api/auth/nonce": "sign-in",
  "/api/auth/siwf": "sign-in",
  "/api/auth/siwe": "sign-in",
  "/api/auth/wallet": "changes the caller's own account only",
};

function adminSurfaceFiles(): string[] {
  const files = new Set<string>(walk(join(APP, "admin"), "page"));
  for (const f of walk(join(APP, "admin"), "layout")) files.add(f);
  // One level of the shared components an admin page imports.
  for (const f of [...files]) {
    for (const m of readFileSync(f, "utf8").matchAll(/from "@\/app\/_components\/([A-Za-z0-9]+)"/g)) {
      const comp = join(APP, "_components", `${m[1]}.tsx`);
      try {
        statSync(comp);
        files.add(comp);
      } catch {
        // not a .tsx component file
      }
    }
  }
  return [...files];
}

test("every API an admin page calls is gated or reviewed", () => {
  const pageApis = new Set(PAGE_APIS.map((a) => a.path.split("?")[0]));
  const seen = new Set<string>();
  for (const file of adminSurfaceFiles()) {
    for (const m of readFileSync(file, "utf8").matchAll(/["'`](\/api\/[A-Za-z0-9/_-]+)/g)) seen.add(m[1].replace(/\/$/, ""));
  }
  assert.ok(seen.size > 5, `found only ${seen.size} API calls`);
  for (const api of seen) {
    const covered = isAdminApiPath(api) || pageApis.has(api) || api in REVIEWED_NON_ADMIN_APIS;
    assert.ok(covered, `admin page calls ${api}, which is not under /api/admin, not in PAGE_APIS, and not reviewed`);
  }
});

// Admin-only handlers outside /api/admin (not called by an /admin page, but admin
// operations all the same): each gets the full three-role check.
const ADMIN_ONLY_ELSEWHERE: { route: string; methods: string[] }[] = [
  { route: "api/audit", methods: ["POST"] },
  { route: "api/backers", methods: ["POST"] },
  { route: "api/capsules/create-spark", methods: ["POST"] },
  { route: "api/capsules/hat", methods: ["POST"] },
  { route: "api/capsules/import-empire", methods: ["POST"] },
  { route: "api/capsules/import-repo", methods: ["POST"] },
  { route: "api/capsules/link-empire", methods: ["POST"] },
  { route: "api/capsules/link-farcaster", methods: ["POST"] },
  { route: "api/capsules/media-kit", methods: ["GET", "POST"] },
  { route: "api/capsules/plugins", methods: ["GET", "POST"] },
  // Without a hearth_id (the body here is not a form) upload takes its admin-only branch.
  { route: "api/upload", methods: ["POST"] },
];

for (const { route, methods } of ADMIN_ONLY_ELSEWHERE) {
  test(`admin-only ${route}: 401 signed out, 403 wrong role, admin passes`, async () => {
    const mod = (await import(`@/app/${route}/route`)) as Record<string, Handler>;
    for (const m of methods) await assertHandlerGated(`/${route}`, m, mod[m]);
  });
}

// Routes whose requireAdmin guards only one branch, covered elsewhere: capsules (review
// views and POST, in PAGE_APIS), reports and team (GET in PAGE_APIS; POST is public),
// add-repo and approve (PAGE_APIS).
const MIXED_REQUIRE_ADMIN_ROUTES = [
  "api/capsules", "api/capsules/add-repo", "api/capsules/approve", "api/reports", "api/team",
];

// Every route file anywhere under app (route groups included) outside /api/admin that
// calls requireAdmin is either fully tested above or a reviewed mixed route. A new one
// fails here until it is added to one of the two.
test("every route outside /api/admin that uses requireAdmin is tested or reviewed", () => {
  const found = walk(APP, "route")
    .filter((f) => !isAdminApiPath(urlOf(f)) && /\brequireAdmin\b/.test(readFileSync(f, "utf8")))
    .map((f) => urlOf(f).slice(1));
  const known = [...ADMIN_ONLY_ELSEWHERE.map((r) => r.route), ...MIXED_REQUIRE_ADMIN_ROUTES];
  assert.deepEqual(found.sort(), known.sort());
});

// An admin stays signed in for 30 days, but the admin powers stop 12 hours after the
// sign-in: every page sends them to sign in again, every admin API route says 401.
test("an admin who signed in over 12 hours ago is asked to sign in again", async () => {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ fid: ADMIN_FID, exp: now + 86_400, iat: now - 13 * 3600 })).toString("base64url");
  const old = `${payload}.${createHmac("sha256", KEY).update(payload).digest("base64url")}`;
  assert.equal(adminGateForCookie(old, "same-origin"), "signed-out");
  const req = new NextRequest(`${ORIGIN}/api/admin/settings`, {
    headers: { origin: ORIGIN, "sec-fetch-site": "same-origin", cookie: `${SESSION_COOKIE}=${old}` },
  });
  assert.equal(requireAdmin(req)?.status, 401);
  assert.equal(isAdmin(req), false);
  assert.equal(adminGateForCookie(mintSession(ADMIN_FID) ?? undefined, "same-origin"), "admin");
  assert.equal(reads, 0);
});
