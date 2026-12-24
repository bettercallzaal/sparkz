import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { crossSiteCookie, readSignedValue, setSessionCookie } from "@/lib/session";
import { linkTo, signInWith } from "@/lib/accounts";
import { safeReturnPath } from "@/lib/return-path";
import { SIGNED_IN_COOKIE } from "@/lib/sign-in-results";
import { canonicalOrigin } from "@/lib/origin";
import { accountSessionValue, linkClaimsFrom } from "@/lib/account-sign-in";
import {
  exchangeCode,
  OAUTH_PROVIDERS,
  OAUTH_STATE_COOKIE,
  providerEnabled,
  signInResultUrl,
  type SignInResult,
} from "@/lib/sign-in-providers";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({ provider: z.enum(OAUTH_PROVIDERS) });
const querySchema = z.object({
  code: z.string().min(1).max(2048).optional(),
  state: z.string().min(1).max(512).optional(),
  error: z.string().max(200).optional(),
});

function same(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

// Every answer is a redirect to the Me page with a result code, and clears the one-time
// state cookie, so a callback URL cannot be replayed.
// A good sign-in started from a Hearth goes back there (lib/return-path.ts); every other
// answer lands on the Me page.
function finish(result: SignInResult, session?: string, next?: string | null): NextResponse {
  const to = result === "ok" && session && next ? new URL(next, canonicalOrigin()) : signInResultUrl(result);
  const res = NextResponse.redirect(to, 303);
  res.cookies.set(OAUTH_STATE_COOKIE, "", crossSiteCookie(0));
  if (session) {
    setSessionCookie(res, session);
    // Readable by the page, so it can tell other tabs that the session changed.
    res.cookies.set(SIGNED_IN_COOKIE, "1", { ...crossSiteCookie(5 * 60), httpOnly: false });
  }
  return res;
}

// GET /api/auth/oauth/<apple|google|github>/callback?code&state - the provider sends the
// browser back here. The signed state cookie from the start route must match the state in
// the URL (this is the CSRF check). Then the code is traded for the provider's user id
// (lib/sign-in-providers.ts) and the person is signed in to that account, or, for a link,
// the provider is added to the account the link was started from (lib/accounts.ts).
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  try {
    const parsed = paramsSchema.safeParse(await params);
    if (!parsed.success || !providerEnabled(parsed.data.provider)) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
    const provider = parsed.data.provider;

    const query = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!query.success) return finish("failed");
    if (query.data.error) return finish("cancelled");

    const saved = readSignedValue(req.cookies.get(OAUTH_STATE_COOKIE)?.value);
    const { code, state } = query.data;
    if (
      !saved ||
      saved.p !== provider ||
      typeof saved.s !== "string" ||
      !code ||
      !state ||
      !same(saved.s, state)
    ) {
      console.warn("[sparkz:auth.oauth] rejected: state missing or does not match");
      return finish("failed");
    }
    const verifier = typeof saved.v === "string" ? saved.v : null;

    let subject: string | null = null;
    try {
      subject = await exchangeCode(provider, code, verifier);
    } catch (exchangeErr) {
      console.warn("[sparkz:auth.oauth] code exchange failed:", (exchangeErr as Error).message);
    }
    if (!subject) return finish("failed");

    const linkFrom = saved.l ? linkClaimsFrom(saved.l) : null;
    if (saved.l && !linkFrom) return finish("needs-session");

    let account;
    if (linkFrom) {
      const linked = await linkTo(linkFrom, provider, subject);
      if (!linked) return finish("needs-session");
      if (!linked.ok) return finish("taken");
      account = linked.account;
    } else {
      account = await signInWith(provider, subject);
    }

    const session = accountSessionValue(account);
    if (!session.ok) return finish(session.status === 403 ? "closed" : "unavailable");
    return finish(linkFrom ? "linked" : "ok", session.value, linkFrom ? null : safeReturnPath(saved.n));
  } catch (err) {
    // A redirect, not a JSON 500: this is a page the browser lands on. The real error is
    // logged here and never shown.
    console.error("[sparkz:auth.oauth.callback.GET]", err);
    return finish("failed");
  }
}
