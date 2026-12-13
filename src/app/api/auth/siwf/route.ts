import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ok, serverError, zodError, forbidCrossSite, tooManyRequests } from "@/lib/http";
import { memoryLimitHit, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS } from "@/lib/memory-limit";
import { clientIpHash } from "@/lib/rate-limit";
import { ALPHA_CLOSED_MESSAGE, isAlphaAllowed } from "@/lib/alpha-access";
import { verifySiwf } from "@/lib/farcaster-auth";
import {
  crossSiteCookie,
  mintSession,
  NONCE_COOKIE,
  readNonceCookie,
  setSessionCookie,
} from "@/lib/session";
import { consumeWebNonce } from "@/lib/web-nonce";

const schema = z.object({
  message: z.string().min(1).max(4000),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/).max(2000),
});

// POST /api/auth/siwf - the web door. Body { message, signature } from auth-kit's
// SignInButton. Verified server-side for this domain and the nonce this server
// issued (/api/auth/nonce, signed and under 10 minutes old), then exchanged for the
// Sparkz session.
export async function POST(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;
    if (memoryLimitHit(`auth:${clientIpHash(req)}`, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS)) {
      return tooManyRequests("Too many sign-in attempts. Wait a few minutes and try again.");
    }

    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) return zodError(parsed.error);

    const nonce = readNonceCookie(req.cookies.get(NONCE_COOKIE)?.value);
    const denied = NextResponse.json(
      { ok: false, error: "Sign-in could not be verified" },
      { status: 401 },
    );
    if (!nonce) return denied;

    let fid: number;
    try {
      fid = await verifySiwf({
        message: parsed.data.message,
        signature: parsed.data.signature as `0x${string}`,
        nonce,
      });
    } catch (verifyErr) {
      console.warn("[sparkz:auth.siwf] rejected:", (verifyErr as Error).message);
      return denied;
    }
    // Single use: spend the nonce only after a valid signature.
    if (!(await consumeWebNonce(nonce))) {
      console.warn("[sparkz:auth.siwf] rejected: nonce already used");
      return denied;
    }

    // Private alpha (lib/alpha-access.ts): only listed identities get a session.
    if (!isAlphaAllowed({ fid })) {
      return NextResponse.json({ ok: false, error: ALPHA_CLOSED_MESSAGE }, { status: 403 });
    }

    const session = mintSession(fid);
    if (!session) {
      return NextResponse.json(
        { ok: false, error: "Sign-in not configured (set SPARKZ_SESSION_SECRET)" },
        { status: 503 },
      );
    }
    const res = ok({ fid });
    setSessionCookie(res, session);
    // One nonce, one sign-in.
    res.cookies.set(NONCE_COOKIE, "", crossSiteCookie(0));
    return res;
  } catch (err) {
    return serverError(err, "auth.siwf.POST");
  }
}
