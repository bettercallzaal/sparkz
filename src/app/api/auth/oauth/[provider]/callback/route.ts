import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { crossSiteCookie, mintSignedValue, readSignedValue, setSessionCookie } from "@/lib/session";
import { completeAccountSignIn, linkClaimsFrom } from "@/lib/account-sign-in";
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
function finish(result: SignInResult, session?: string, native = false): NextResponse {
  let destination = signInResultUrl(result);
  if (native) {
    const handoff = session ? mintSignedValue({ p: "native-session", s: session }, 60) : null;
    destination = new URL("sparkz://auth/callback");
    destination.searchParams.set("result", result);
    if (handoff) destination.searchParams.set("handoff", handoff);
  }
  const res = NextResponse.redirect(destination, 303);
  res.cookies.set(OAUTH_STATE_COOKIE, "", crossSiteCookie(0));
  if (session) setSessionCookie(res, session);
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

    const saved = readSignedValue(req.cookies.get(OAUTH_STATE_COOKIE)?.value);
    const native = saved?.n === true;
    const query = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!query.success) return finish("failed");
    if (query.data.error) return finish("cancelled", undefined, native);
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
    if (!subject) return finish("failed", undefined, native);

    const linkFrom = saved.l ? linkClaimsFrom(saved.l) : null;
    if (saved.l && !linkFrom) return finish("needs-session", undefined, native);

    const completed = await completeAccountSignIn(provider, subject, linkFrom);
    if (!completed.ok) return finish(completed.result, undefined, native);
    return finish(completed.linked ? "linked" : "ok", completed.session, native);
  } catch (err) {
    // A redirect, not a JSON 500: this is a page the browser lands on. The real error is
    // logged here and never shown.
    console.error("[sparkz:auth.oauth.callback.GET]", err);
    return finish("failed");
  }
}
