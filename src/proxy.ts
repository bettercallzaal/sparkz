import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_SIGN_IN_PATH, adminGate, isAdminApiPath, isAdminPagePath } from "@/lib/admin-gate";

// The server-side gate in front of every /admin page and every /api/admin route. It runs
// on each request for those paths, including the RSC payload and prefetch requests the
// client router makes, so a page's own client code is never the only check.
//   pages: signed out -> redirect to sign in; signed in but not an admin -> 404.
//   APIs:  signed out -> 401; signed in but not an admin -> 403.
// app/admin/layout.tsx repeats the page check, and each admin API route still calls
// requireAdmin (lib/auth.ts) itself, so neither depends on this file alone.
export function proxy(req: NextRequest): NextResponse {
  const { pathname } = req.nextUrl;
  const api = isAdminApiPath(pathname);
  if (!api && !isAdminPagePath(pathname)) return NextResponse.next();

  const gate = adminGate(req);
  if (gate === "admin") {
    // Admin answers are never cached by a shared cache, whatever the route sets.
    const res = NextResponse.next();
    res.headers.set("cache-control", "private, no-store");
    return res;
  }

  if (api) {
    const res = gate === "signed-out"
      ? NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 })
      : NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    res.headers.set("cache-control", "no-store");
    return res;
  }
  if (gate === "not-admin") {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  const url = req.nextUrl.clone();
  url.pathname = ADMIN_SIGN_IN_PATH;
  url.search = "";
  url.searchParams.set("next", pathname);
  const res = NextResponse.redirect(url, 307);
  res.headers.set("cache-control", "no-store");
  return res;
}

// The matcher is wide on purpose: Next matches it case-sensitively, so a narrow
// ["/admin/:path*"] would never run for "/Admin". The helpers decide; everything that is
// not an admin path returns NextResponse.next() on the first line. Static assets are skipped.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
