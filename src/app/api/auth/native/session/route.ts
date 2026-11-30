import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { readSignedValue, setSessionCookie } from "@/lib/session";
import { serverError } from "@/lib/http";

export const dynamic = "force-dynamic";
const bodySchema = z.object({ handoff: z.string().min(20).max(4096) });

// GitHub's in-app browser finishes OAuth in its own cookie jar. The callback sends this
// one-minute, signed handoff to the app, which exchanges it here for the normal HttpOnly
// Sparkz session cookie in the WebView.
export async function POST(req: NextRequest) {
  try {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ ok: false, error: "Invalid input" }, { status: 400 });
    const signed = readSignedValue(parsed.data.handoff);
    if (signed?.p !== "native-session" || typeof signed.s !== "string") {
      return NextResponse.json({ ok: false, error: "Invalid or expired handoff" }, { status: 401 });
    }
    const response = NextResponse.json({ ok: true });
    setSessionCookie(response, signed.s);
    return response;
  } catch (err) {
    return serverError(err, "auth.native.session.POST");
  }
}
