import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { forbidCrossSite, ok, serverError, tooManyRequests, zodError } from "@/lib/http";
import { SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS } from "@/lib/memory-limit";
import { clientIpHash, durableLimitHit } from "@/lib/rate-limit";
import { providerEnabled } from "@/lib/sign-in-providers";
import { emailHash, newCode, normalizeEmail, sendCodeEmail, storeCode } from "@/lib/email-code";
import { SIGN_IN_NOT_CONFIGURED } from "@/lib/account-sign-in";

export const dynamic = "force-dynamic";

const schema = z.object({ email: z.email().max(254) }).strict();

// Codes sent to one address per 10 minutes, so Sparkz cannot be used to flood an inbox.
const EMAIL_SEND_LIMIT = 5;

// POST /api/auth/email/start { email } - email a six-digit sign-in code (lib/email-code.ts).
// The same answer whether or not the address has a Sparkz account. 404 while email
// sign-in is not configured (RESEND_API_KEY and SPARKZ_EMAIL_FROM).
export async function POST(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;
    if (!providerEnabled("email")) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
    if (await durableLimitHit(`email-start-ip:${clientIpHash(req)}`, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS)) {
      return tooManyRequests("Too many sign-in attempts. Wait a few minutes and try again.");
    }

    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) return zodError(parsed.error);
    const email = normalizeEmail(parsed.data.email);

    const perAddress = emailHash(email);
    if (!perAddress) {
      return NextResponse.json({ ok: false, error: SIGN_IN_NOT_CONFIGURED }, { status: 503 });
    }
    if (await durableLimitHit(`email-code:${perAddress}`, EMAIL_SEND_LIMIT, SIGN_IN_WINDOW_MS)) {
      // enterCode: codes already went to this address, so the page keeps the place to type one.
      return NextResponse.json(
        { ok: false, error: "Too many codes for this email. Wait a few minutes and try again.", enterCode: true },
        { status: 429 },
      );
    }

    const code = newCode();
    await storeCode(email, code);
    try {
      await sendCodeEmail(email, code);
    } catch (sendErr) {
      console.error("[sparkz:auth.email.start] send failed:", (sendErr as Error).message);
      return NextResponse.json(
        { ok: false, error: "We could not send the code. Try again in a minute." },
        { status: 502 },
      );
    }
    return ok({ sent: true });
  } catch (err) {
    return serverError(err, "auth.email.start.POST");
  }
}
