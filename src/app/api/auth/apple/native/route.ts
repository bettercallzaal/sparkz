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
import {
  APPLE_NONCE_COOKIE,
  APPLE_NONCE_MAX_AGE,
  consumeStoredNonce,
  newNonce,
  nonceHash,
  storeNonce,
  verifyAppleIdentityToken,
} from "@/lib/apple-native";

export const dynamic = "force-dynamic";

// Native Sign in with Apple for the iPhone app (ORD-1178 step 1). Two steps:
//
// GET  /api/auth/apple/native - a fresh nonce, stored server-side for 10 minutes and also
//      kept in a signed 10-minute cookie.
//      The app gives Apple's sheet the SHA-256 of it (SparkzAppleSignIn.swift).
// POST /api/auth/apple/native { identityToken, link? } - check the token Apple's sheet
//      returned (lib/apple-native.ts: Apple's signature, issuer, audience, age, and the
//      nonce from the cookie, used once across all instances), then sign in to that Apple user's account, or
//      with link: true add Apple to the signed-in person's account. The same Apple user
//      gets the same account as the web flow (provider "apple", same subject).
//
// 404 while sessions are not configured. No Apple key is needed on the server.

const bodySchema = z
  .object({
    identityToken: z.string().min(20).max(8192),
    link: z.boolean().optional(),
  })
  .strict();

function notFound() {
  return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
}

function clearNonce(res: NextResponse): NextResponse {
  res.cookies.set(APPLE_NONCE_COOKIE, "", crossSiteCookie(0));
  return res;
}

function refused(message: string, status: number): NextResponse {
  return clearNonce(NextResponse.json({ ok: false, error: message }, { status }));
}

export async function GET(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;
    if (!sessionConfigured()) return notFound();
    if (memoryLimitHit(`auth:${clientIpHash(req)}`, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS)) {
      return tooManyRequests("Too many sign-in attempts. Wait a few minutes and try again.");
    }
    const nonce = newNonce();
    const cookie = mintSignedValue({ n: nonce }, APPLE_NONCE_MAX_AGE);
    if (!cookie || !(await storeNonce(nonce))) return notFound();
    const res = ok({ nonce });
    res.cookies.set(APPLE_NONCE_COOKIE, cookie, crossSiteCookie(APPLE_NONCE_MAX_AGE));
    return res;
  } catch (err) {
    return serverError(err, "auth.apple.native.GET");
  }
}

export async function POST(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;
    if (!sessionConfigured()) return notFound();
    if (memoryLimitHit(`auth:${clientIpHash(req)}`, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS)) {
      return tooManyRequests("Too many sign-in attempts. Wait a few minutes and try again.");
    }

    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);

    // Adding Apple to an account needs a session, checked before anything is read.
    const claims = parsed.data.link ? signInChangeClaims(req) : null;
    if (parsed.data.link && !claims) return refused("Sign in first to add Apple.", 401);

    const saved = readSignedValue(req.cookies.get(APPLE_NONCE_COOKIE)?.value);
    const nonce = typeof saved?.n === "string" ? saved.n : null;
    if (!nonce || !(await consumeStoredNonce(nonce))) {
      return refused("Sign-in timed out. Try again.", 401);
    }

    const check = await verifyAppleIdentityToken(parsed.data.identityToken, nonceHash(nonce));
    if (!check.ok) {
      console.warn("[sparkz:auth.apple.native] token refused:", check.reason);
      return refused("Apple sign-in could not be checked. Try again.", 401);
    }

    let account: AccountView;
    if (claims) {
      const linked = await linkTo(claims, "apple", check.subject);
      if (!linked) return refused("Sign in first to add Apple.", 401);
      if (!linked.ok) return refused("That Apple ID already signs in to a different Sparkz account.", 409);
      account = linked.account;
    } else {
      account = await signInWith("apple", check.subject);
    }

    const session = accountSessionValue(account);
    if (!session.ok) return refused(session.error, session.status);
    const res = ok({ signedIn: true, linked: Boolean(claims) });
    setSessionCookie(res, session.value);
    return clearNonce(res);
  } catch (err) {
    return serverError(err, "auth.apple.native.POST");
  }
}
