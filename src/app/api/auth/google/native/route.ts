import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { forbidCrossSite, ok, serverError, tooManyRequests, zodError } from "@/lib/http";
import { memoryLimitHit, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS } from "@/lib/memory-limit";
import { clientIpHash } from "@/lib/rate-limit";
import {
  crossSiteCookie,
  mintSignedValue,
  readSignedValue,
  signInChangeClaims,
  sessionConfigured,
  setSessionCookie,
} from "@/lib/session";
import { linkTo, signInWith, type AccountView } from "@/lib/accounts";
import { accountSessionValue } from "@/lib/account-sign-in";
import { APPLE_NONCE_MAX_AGE, consumeStoredNonce, newNonce, storeNonce } from "@/lib/apple-native";
import { GOOGLE_NONCE_COOKIE, googleTokenEnabled, verifyGoogleIdToken } from "@/lib/google-native";

export const dynamic = "force-dynamic";

// Native Google sign-in for the iPhone app (ORD-1337). Two steps, the same shape as
// /api/auth/apple/native:
//
// GET  /api/auth/google/native - a fresh nonce, stored server-side for 10 minutes (the
//      shared single-use store in lib/apple-native.ts) and kept in a signed cookie. The
//      app gives Google's sheet this nonce.
// POST /api/auth/google/native { idToken, link? } - check the ID token the sheet returned
//      (lib/google-native.ts: Google's signature, issuer, audience, age, and the nonce
//      from the cookie, used once across all instances), then sign in to that Google
//      user's account, or with link: true add Google to the signed-in person's account.
//      The same Google user gets the same account as the web flow (provider "google").
//
// The website posts here too, from /auth/google (lib/google-web.ts).
//
// 404 until the iOS or the web client id (public ids, not secrets) is set.

const bodySchema = z
  .object({
    idToken: z.string().min(20).max(8192),
    link: z.boolean().optional(),
  })
  .strict();

function notFound() {
  return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
}

function clearNonce(res: NextResponse): NextResponse {
  res.cookies.set(GOOGLE_NONCE_COOKIE, "", crossSiteCookie(0));
  return res;
}

function refused(message: string, status: number): NextResponse {
  return clearNonce(NextResponse.json({ ok: false, error: message }, { status }));
}

export async function GET(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;
    if (!sessionConfigured() || !googleTokenEnabled()) return notFound();
    if (memoryLimitHit(`auth:${clientIpHash(req)}`, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS)) {
      return tooManyRequests("Too many sign-in attempts. Wait a few minutes and try again.");
    }
    const nonce = newNonce();
    const cookie = mintSignedValue({ n: nonce }, APPLE_NONCE_MAX_AGE);
    if (!cookie || !(await storeNonce(nonce))) return notFound();
    const res = ok({ nonce });
    res.cookies.set(GOOGLE_NONCE_COOKIE, cookie, crossSiteCookie(APPLE_NONCE_MAX_AGE));
    return res;
  } catch (err) {
    return serverError(err, "auth.google.native.GET");
  }
}

export async function POST(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;
    if (!sessionConfigured() || !googleTokenEnabled()) return notFound();
    if (memoryLimitHit(`auth:${clientIpHash(req)}`, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS)) {
      return tooManyRequests("Too many sign-in attempts. Wait a few minutes and try again.");
    }

    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);

    // Adding Google to an account needs a session, checked before anything is read.
    const claims = parsed.data.link ? signInChangeClaims(req) : null;
    if (parsed.data.link && !claims) return refused("Sign in first to add Google.", 401);

    const saved = readSignedValue(req.cookies.get(GOOGLE_NONCE_COOKIE)?.value);
    const nonce = typeof saved?.n === "string" ? saved.n : null;
    if (!nonce || !(await consumeStoredNonce(nonce))) {
      return refused("Sign-in timed out. Try again.", 401);
    }

    const check = await verifyGoogleIdToken(parsed.data.idToken, nonce);
    if (!check.ok) {
      console.warn("[sparkz:auth.google.native] token refused:", check.reason);
      return refused("Google sign-in could not be checked. Try again.", 401);
    }

    let account: AccountView;
    if (claims) {
      const linked = await linkTo(claims, "google", check.subject);
      if (!linked) return refused("Sign in first to add Google.", 401);
      if (!linked.ok) return refused("That Google account already signs in to a different Sparkz account.", 409);
      account = linked.account;
    } else {
      account = await signInWith("google", check.subject);
    }

    const session = accountSessionValue(account);
    if (!session.ok) return refused(session.error, session.status);
    const res = ok({ signedIn: true, linked: Boolean(claims) });
    setSessionCookie(res, session.value);
    return clearNonce(res);
  } catch (err) {
    return serverError(err, "auth.google.native.POST");
  }
}
