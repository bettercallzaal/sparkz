import type { NextRequest } from "next/server";
import { ok, serverError, forbidCrossSite } from "@/lib/http";
import { clearSessionCookie } from "@/lib/session";
import { clearDeviceCookie, releaseDevice } from "@/lib/push-device";

// POST /api/auth/logout - end the creator session, and stop this phone getting the account's
// notifications (lib/push-device.ts). It works without a live session too, because the
// session may have expired while the phone was still registered.
export async function POST(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;

    const res = ok({ signedOut: true });
    clearSessionCookie(res);
    try {
      await releaseDevice(req);
      clearDeviceCookie(res);
    } catch (err) {
      // Never keep someone signed in because of this. The device cookie stays, so the next
      // sign-out or sign-in on this phone releases it.
      console.error("[sparkz:push.release]", err instanceof Error ? err.message : "unknown");
    }
    return res;
  } catch (err) {
    return serverError(err, "auth.logout.POST");
  }
}
