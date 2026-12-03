import type { NextRequest } from "next/server";
import { readSessionClaims, sessionClaims, type SessionClaims } from "@/lib/session";
import { isAlphaAllowed } from "@/lib/alpha-access";
import { isAdminAddress, isAdminFid } from "@/lib/admin-identities";

// The one admin gate, shared by the /admin pages (src/proxy.ts and app/admin/layout.tsx)
// and the admin API routes (requireAdmin in lib/auth.ts). Takes already verified claims (from
// sessionClaims, which also drops cross-site requests and alpha-locked sessions).
//   "signed-out" - no verified session: pages send the visitor to sign in, APIs say 401.
//   "not-admin"  - a verified session that is not on the allowlist: pages 404, APIs 403.
//   "admin"      - allowed.
export type AdminGate = "signed-out" | "not-admin" | "admin";

export function adminGateFor(claims: SessionClaims | null | undefined): AdminGate {
  if (!claims) return "signed-out";
  return isAdminFid(claims.fid) || isAdminAddress(claims.address) ? "admin" : "not-admin";
}

export function adminGate(req: NextRequest): AdminGate {
  return adminGateFor(sessionClaims(req));
}

// For a server component (app/admin/layout.tsx), which has the cookie and the
// sec-fetch-site header but no NextRequest. Same rules as sessionClaims: a cross-site
// request has no session, and an alpha-locked session counts as none.
export function adminGateForCookie(cookieValue: string | undefined, secFetchSite: string | null): AdminGate {
  if (secFetchSite === "cross-site") return "signed-out";
  const claims = readSessionClaims(cookieValue);
  return adminGateFor(isAlphaAllowed(claims) ? claims : null);
}

// Next routes are case-sensitive, so "/Admin" is not a page today. The gate does not rely
// on that: it matches the segment case-insensitively and ignores trailing slashes, so a
// variant that a rewrite, a server setting or a later Next change started to route is
// still refused. A path that is not an admin path is only ever let through untouched.
function normalized(pathname: string): string {
  return pathname.toLowerCase().replace(/\/+$/, "");
}

export function isAdminPagePath(pathname: string): boolean {
  const p = normalized(pathname);
  return p === "/admin" || p.startsWith("/admin/");
}

export function isAdminApiPath(pathname: string): boolean {
  const p = normalized(pathname);
  return p === "/api/admin" || p.startsWith("/api/admin/");
}

// Where a signed-out visitor goes, with a same-site path to come back to.
export const ADMIN_SIGN_IN_PATH = "/admin-sign-in";
