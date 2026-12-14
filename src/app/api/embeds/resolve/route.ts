import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, forbidCrossSite, ok, serverError, tooManyRequests, zodError } from "@/lib/http";
import { sessionClaims } from "@/lib/session";
import { memoryLimitHit } from "@/lib/memory-limit";
import { clientIpHash } from "@/lib/rate-limit";
import { EmbedError, resolveMedia } from "@/lib/embeds/resolve";

export const dynamic = "force-dynamic";

// POST /api/embeds/resolve { url } - turn a link into a media snapshot (doc 2491, PR 1): an
// allowlisted player, or an Open Graph card. Signed-in only, since it makes the server fetch
// the link; cross-site refused first; 20 per 10 minutes per caller. The fetch itself is
// fenced in lib/embeds/resolve.ts (https, public hosts only, no redirects, size and time caps).
const bodySchema = z.object({ url: z.string().trim().min(8).max(2000) }).strict();
const LIMIT = 20;
const WINDOW_MS = 10 * 60 * 1000;

export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    if (!sessionClaims(req)) return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });
    if (memoryLimitHit(`embeds:${clientIpHash(req)}`, LIMIT, WINDOW_MS)) {
      return tooManyRequests("Too many links at once. Wait a few minutes and try again.");
    }
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    try {
      return ok(await resolveMedia(parsed.data.url));
    } catch (err) {
      if (err instanceof EmbedError) return badRequest(`That link can't be shown: ${err.message}.`);
      throw err;
    }
  } catch (err) {
    return serverError(err, "embeds.resolve.POST");
  }
}
