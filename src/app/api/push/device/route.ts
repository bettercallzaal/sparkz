import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { sessionClaims } from "@/lib/session";
import { boosterId } from "@/lib/boost-state";
import { ok, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { pushConfigured } from "@/lib/push";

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
    const updatedAt = new Date().toISOString();
    const db = getServiceClient();
    // A token is only ever refreshed by the user it already belongs to. An upsert on token
    // would let a signed-in user who posts someone else's token take that row over.
    const { error: insertError } = await db.from("push_device_tokens").insert({ user_id: userId, token, platform, updated_at: updatedAt });
    if (!insertError) return ok({ registered: true });
    if (insertError.code !== "23505") throw insertError;
    const { data, error } = await db.from("push_device_tokens").update({ platform, updated_at: updatedAt }).eq("token", token).eq("user_id", userId).select();
    if (error) throw error;
    if (!data || (data as unknown[]).length === 0) return NextResponse.json({ ok: false, error: "This device is registered to another account" }, { status: 409 });
    return ok({ registered: true });
  } catch (err) { return serverError(err, "push.device.POST"); }
}
