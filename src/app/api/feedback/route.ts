import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { feedbackEnabled, feedbackSchema, sendFeedback } from "@/lib/feedback";
import { forbidCrossSite, ok, serverError, tooManyRequests, zodError } from "@/lib/http";
import { memoryLimitHit } from "@/lib/memory-limit";
import { clientIpHash } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const WINDOW_MS = 10 * 60 * 1000;
const PER_PERSON = 3;
// Every issue emails the people watching the repo, so a flood from many addresses stops too.
const PER_INSTANCE = 20;

// POST /api/feedback { text, name? } - open a GitHub issue from the feedback form, no
// account needed. 404 while SPARKZ_FEEDBACK_GITHUB_TOKEN is unset.
export async function POST(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;
    if (!feedbackEnabled()) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });

    const parsed = feedbackSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);

    if (
      memoryLimitHit(`feedback:${clientIpHash(req)}`, PER_PERSON, WINDOW_MS) ||
      memoryLimitHit("feedback:all", PER_INSTANCE, WINDOW_MS)
    ) {
      return tooManyRequests("That is a lot of feedback at once. Wait a few minutes and try again.");
    }

    try {
      await sendFeedback(parsed.data);
    } catch (sendErr) {
      // The name only: a fetch error message can quote the request headers, token included.
      console.error("[sparkz:feedback.POST] send failed:", (sendErr as Error).name);
      return NextResponse.json(
        { ok: false, error: "We could not send it. Your text is still here, so try again in a minute." },
        { status: 502 },
      );
    }
    return ok({ sent: true }, 201);
  } catch (err) {
    return serverError(err, "feedback.POST");
  }
}
