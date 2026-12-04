import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { joinWaitlistSchema } from "@/lib/validation/schemas";
import { ok, serverError, zodError, forbidCrossSite, tooManyRequests } from "@/lib/http";
import { memoryLimitHit } from "@/lib/memory-limit";
import {
  clientIpHash,
  waitlistCountInWindow,
  WAITLIST_PER_IP_LIMIT,
  WAITLIST_PER_IP_WINDOW_MS,
  WAITLIST_SITE_LIMIT,
  WAITLIST_SITE_WINDOW_MS,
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

    // Per IP first (cheap, in memory), then the site-wide ceiling in Postgres.
    if (memoryLimitHit(`waitlist:${clientIpHash(req)}`, WAITLIST_PER_IP_LIMIT, WAITLIST_PER_IP_WINDOW_MS)) {
      return tooManyRequests("Too many sign-ups from here. Try again in an hour.");
    }
    if ((await waitlistCountInWindow(WAITLIST_SITE_WINDOW_MS)) >= WAITLIST_SITE_LIMIT) {
      return tooManyRequests("The waitlist is busy right now. Try again in a few minutes.");
    }

    const email = parsed.data.email.trim().toLowerCase();
    const supabase = getServiceClient();
    const { error } = await supabase.from("waitlist").insert({
      email,
      ref: parsed.data.ref ?? null,
      interest: parsed.data.interest ?? null,
    });

    // Unique-violation = already joined; treat as success, don't leak which.
    if (error && error.code !== "23505") throw error;

    return ok({ joined: true }, 201);
  } catch (err) {
    return serverError(err, "waitlist.POST");
  }
}
