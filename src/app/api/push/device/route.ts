import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { sessionClaims } from "@/lib/session";
import { boosterId } from "@/lib/boost-state";
import { ok, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { pushConfigured } from "@/lib/push";
import { registerDevice, setDeviceCookie } from "@/lib/push-device";

const schema = z.object({ token: z.string().trim().min(1).max(4096), platform: z.enum(["ios", "android"]) }).strict();

export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req); if (crossSite) return crossSite;
  try {
    const claims = sessionClaims(req);
    if (!claims) return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401 });
    const userId = boosterId(claims);
    if (!userId) return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401 });
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    if (!pushConfigured(parsed.data.platform)) return ok({ registered: false, disabled: true });
    const { token, platform } = parsed.data;
    const rowId = await registerDevice(req, userId, token, platform);
    if (!rowId) return NextResponse.json({ ok: false, error: "This device is registered to another account" }, { status: 409 });
    const res = ok({ registered: true });
    setDeviceCookie(res, rowId, userId);
    return res;
  } catch (err) { return serverError(err, "push.device.POST"); }
}
