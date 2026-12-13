import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { ok, serverError, tooManyRequests } from "@/lib/http";
import { memoryLimitHit, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS } from "@/lib/memory-limit";
import { clientIpHash } from "@/lib/rate-limit";
import { NextResponse } from "next/server";
import { storeWebNonce } from "@/lib/web-nonce";
import { crossSiteCookie, mintNonceCookie, NONCE_COOKIE, NONCE_MAX_AGE } from "@/lib/session";

// GET /api/auth/nonce - a fresh server-issued nonce for the web (SIWF) door. auth-kit
// puts it in the message the user signs; /api/auth/siwf only accepts a message that
// carries the nonce held in this signed, time-limited httpOnly cookie (see
// mintNonceCookie), so a signed message cannot be replayed later.
export async function GET(req: NextRequest) {
  try {
    if (memoryLimitHit(`auth:${clientIpHash(req)}`, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS)) {
      return tooManyRequests("Too many sign-in attempts. Wait a few minutes and try again.");
    }
    const nonce = randomBytes(16).toString("hex");
    const cookie = mintNonceCookie(nonce);
    if (!cookie) {
      return NextResponse.json(
        { ok: false, error: "Sign-in not configured (set SPARKZ_SESSION_SECRET)" },
        { status: 503 },
      );
    }
    // Fails closed: if the shared store cannot take the nonce, this throws and answers 500.
    if (!(await storeWebNonce(nonce))) {
      return NextResponse.json(
        { ok: false, error: "Sign-in not configured (set SPARKZ_SESSION_SECRET)" },
        { status: 503 },
      );
    }
    const res = ok({ nonce });
    res.cookies.set(NONCE_COOKIE, cookie, crossSiteCookie(NONCE_MAX_AGE));
    return res;
  } catch (err) {
    return serverError(err, "auth.nonce.GET");
  }
}
