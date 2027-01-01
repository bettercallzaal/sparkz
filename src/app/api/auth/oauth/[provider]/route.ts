import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { serverError } from "@/lib/http";
import { memoryLimitHit, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS } from "@/lib/memory-limit";
import { clientIpHash } from "@/lib/rate-limit";
import { safeReturnPath } from "@/lib/return-path";
import { crossSiteCookie, mintSignedValue, signInChangeClaims } from "@/lib/session";
import {
  OAUTH_PROVIDERS,
  OAUTH_STATE_COOKIE,
  OAUTH_STATE_MAX_AGE,
  providerEnabled,
  signInResultUrl,
  startAuthorization,
} from "@/lib/sign-in-providers";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({ provider: z.enum(OAUTH_PROVIDERS) });
const querySchema = z.object({ link: z.enum(["1"]).optional(), next: z.string().max(400).optional() });

// GET /api/auth/oauth/<apple|google|github>[?link=1] - start a sign-in with that provider.
// The Me page links here; the browser leaves for the provider and comes back to
// ./callback. With ?link=1 a signed-in person adds this provider to their account instead
// of signing in. 404 while the provider's env vars are missing (lib/sign-in-providers.ts).
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  try {
    const parsed = paramsSchema.safeParse(await params);
    if (!parsed.success || !providerEnabled(parsed.data.provider)) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
    const provider = parsed.data.provider;
    const query = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!query.success) {
      return NextResponse.json({ ok: false, error: "Invalid input" }, { status: 400 });
    }

    if (memoryLimitHit(`auth:${clientIpHash(req)}`, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS)) {
      return NextResponse.redirect(signInResultUrl("busy"), 303);
    }

    // Adding a way to sign in needs a session. sessionClaims refuses cross-site requests,
    // so another site cannot start a link for whoever is signed in here.
    let link: { fid?: number; addr?: string; uid?: string } | null = null;
    if (query.data.link === "1") {
      const claims = signInChangeClaims(req);
      if (!claims) return NextResponse.redirect(signInResultUrl("needs-session"), 303);
      link = {
        ...(claims.fid ? { fid: claims.fid } : {}),
        ...(claims.address ? { addr: claims.address } : {}),
        ...(claims.accountId ? { uid: claims.accountId } : {}),
      };
    }

    // ?next=/c/<slug>#boost: where to land after a sign-in. Same-site paths only; anything
    // else is dropped and the person lands on the Me page as before.
    const next = link ? null : safeReturnPath(query.data.next);

    const start = startAuthorization(provider);
    const cookie = start
      ? mintSignedValue({ p: provider, s: start.state, v: start.codeVerifier, l: link, n: next }, OAUTH_STATE_MAX_AGE)
      : null;
    if (!start || !cookie) return NextResponse.redirect(signInResultUrl("unavailable"), 303);

    const res = NextResponse.redirect(start.url, 303);
    res.cookies.set(OAUTH_STATE_COOKIE, cookie, crossSiteCookie(OAUTH_STATE_MAX_AGE));
    return res;
  } catch (err) {
    return serverError(err, "auth.oauth.start.GET");
  }
}
