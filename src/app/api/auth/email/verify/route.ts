import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { forbidCrossSite, ok, serverError, tooManyRequests, zodError } from "@/lib/http";
import { memoryLimitHit, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS } from "@/lib/memory-limit";
import { clientIpHash } from "@/lib/rate-limit";
import { providerEnabled } from "@/lib/sign-in-providers";
import { checkCode, normalizeEmail } from "@/lib/email-code";
import { linkTo, signInWith, type AccountView } from "@/lib/accounts";
import { accountSessionValue } from "@/lib/account-sign-in";
import { signInChangeClaims, setSessionCookie } from "@/lib/session";

export const dynamic = "force-dynamic";

const schema = z
  .object({
    email: z.email().max(254),
    code: z.string().regex(/^\d{6}$/, "six digits"),
    link: z.boolean().optional(),
  })
  .strict();

// POST /api/auth/email/verify { email, code, link? } - check the emailed code and sign in
// to that email's account (made on first sign-in). With link: true, a signed-in person adds
// the email to their account instead. 404 while email sign-in is not configured.
export async function POST(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;
    if (!providerEnabled("email")) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
    if (memoryLimitHit(`auth:${clientIpHash(req)}`, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS)) {
      return tooManyRequests("Too many sign-in attempts. Wait a few minutes and try again.");
    }

    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) return zodError(parsed.error);
    const email = normalizeEmail(parsed.data.email);

    // Checked before the code, so a link attempt without a session does not use it up.
    const claims = parsed.data.link ? signInChangeClaims(req) : null;
    if (parsed.data.link && !claims) {
      return NextResponse.json({ ok: false, error: "Sign in first to add an email." }, { status: 401 });
    }

    const check = await checkCode(email, parsed.data.code);
    if (check === "expired") {
      return NextResponse.json({ ok: false, error: "That code has expired. Ask for a new one." }, { status: 401 });
    }
    if (check === "wrong") {
      return NextResponse.json({ ok: false, error: "That code is not right." }, { status: 401 });
    }

    let account: AccountView;
    if (claims) {
      const linked = await linkTo(claims, "email", email);
      if (!linked) {
        return NextResponse.json({ ok: false, error: "Sign in first to add an email." }, { status: 401 });
      }
      if (!linked.ok) {
        return NextResponse.json(
          { ok: false, error: "That email already signs in to a different Sparkz account." },
          { status: 409 },
        );
      }
      account = linked.account;
    } else {
      account = await signInWith("email", email);
    }

    const session = accountSessionValue(account);
    if (!session.ok) return NextResponse.json({ ok: false, error: session.error }, { status: session.status });
    const res = ok({ signedIn: true, linked: Boolean(claims) });
    setSessionCookie(res, session.value);
    return res;
  } catch (err) {
    return serverError(err, "auth.email.verify.POST");
  }
}
