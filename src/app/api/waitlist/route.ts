import type { NextRequest } from "next/server";
import { joinWaitlistSchema } from "@/lib/validation/schemas";
import { ok, serverError, zodError, forbidCrossSite, tooManyRequests } from "@/lib/http";
import {
  clientIpHash,
  joinWaitlistWithinLimits,
} from "@/lib/rate-limit";

// POST /api/waitlist - public "Join Sparkz" capture. Intentionally NOT admin-gated
// (anyone can join). A single validated insert-only op; duplicate emails resolve
// to a friendly success (no enumeration leak). Reads are not exposed here.
export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const body = await req.json().catch(() => null);
    const parsed = joinWaitlistSchema.safeParse(body);
    if (!parsed.success) return zodError(parsed.error);

    const email = parsed.data.email.trim().toLowerCase();
    const accepted = await joinWaitlistWithinLimits({
      email,
      ref: parsed.data.ref ?? null,
      interest: parsed.data.interest ?? null,
      ipHash: clientIpHash(req),
    });
    if (!accepted) return tooManyRequests("Too many sign-ups from here or the waitlist is busy. Try again later.");

    return ok({ joined: true }, 201);
  } catch (err) {
    return serverError(err, "waitlist.POST");
  }
}
