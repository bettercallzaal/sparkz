import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { completeAccountSignIn } from "@/lib/account-sign-in";
import { crossSiteCookie, mintSignedValue, readSignedValue, sessionClaims, setSessionCookie } from "@/lib/session";
import { providerEnabled } from "@/lib/sign-in-providers";
import { verifyAppleIdentityToken } from "@/lib/apple-identity-token";
import { serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  identityToken: z.string().min(32).max(8192),
  nonce: z.string().min(20).max(100),
  link: z.boolean().optional().default(false),
});
const NONCE_COOKIE = "sparkz_apple_native_nonce";
const NONCE_MAX_AGE = 5 * 60;

export async function GET() {
  try {
    if (!providerEnabled("apple")) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    const nonce = randomBytes(32).toString("base64url");
    const signed = mintSignedValue({ p: "apple-native-nonce", n: nonce }, NONCE_MAX_AGE);
    if (!signed) return NextResponse.json({ ok: false, error: "Sign-in unavailable" }, { status: 503 });
    const response = NextResponse.json({ ok: true, nonce });
    response.cookies.set(NONCE_COOKIE, signed, crossSiteCookie(NONCE_MAX_AGE));
    return response;
  } catch (err) {
    return serverError(err, "auth.apple.native.GET");
  }
}

// Native Sign in with Apple returns a signed identity token rather than an OAuth code.
// Verify Apple's signature, issuer, expiry and allowed audience before entering the same
// account/link/session path used by the browser OAuth callback.
export async function POST(req: NextRequest) {
  try {
    if (!providerEnabled("apple")) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ ok: false, error: "Invalid input" }, { status: 400 });

    const nonceState = readSignedValue(req.cookies.get(NONCE_COOKIE)?.value);
    if (nonceState?.p !== "apple-native-nonce" || nonceState.n !== parsed.data.nonce) {
      return NextResponse.json({ ok: false, error: "Sign-in expired. Try again." }, { status: 401 });
    }

    const linkFrom = parsed.data.link ? sessionClaims(req) : null;
    if (parsed.data.link && !linkFrom) {
      return NextResponse.json({ ok: false, error: "Sign in before linking Apple" }, { status: 401 });
    }
    const subject = await verifyAppleIdentityToken(parsed.data.identityToken, parsed.data.nonce);
    if (!subject) {
      const response = NextResponse.json({ ok: false, error: "Apple sign-in could not be verified" }, { status: 401 });
      response.cookies.set(NONCE_COOKIE, "", crossSiteCookie(0));
      return response;
    }

    const completed = await completeAccountSignIn("apple", subject, linkFrom);
    if (!completed.ok) {
      const status = completed.result === "needs-session" ? 401 : completed.result === "unavailable" ? 503 : 409;
      const response = NextResponse.json({ ok: false, error: completed.result }, { status });
      response.cookies.set(NONCE_COOKIE, "", crossSiteCookie(0));
      return response;
    }
    const response = NextResponse.json({ ok: true, linked: completed.linked });
    response.cookies.set(NONCE_COOKIE, "", crossSiteCookie(0));
    setSessionCookie(response, completed.session);
    return response;
  } catch (err) {
    return serverError(err, "auth.apple.native.POST");
  }
}
