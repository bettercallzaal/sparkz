import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, forbidCrossSite, ok, serverError } from "@/lib/http";
import { sessionClaims } from "@/lib/session";
import { requireAdmin } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase/server";
import { iosBetaUrl } from "@/lib/ios-beta";

export const dynamic = "force-dynamic";
const input = z.object({ testflightUrl: z.string().trim().max(300).nullable() }).strict();

// Zaal only: his FID or zaal.eth. Not the general admin list, which now also holds
// IMan's wallet (#519) and may grow. The shared admin gate runs first (401 signed out,
// 403 not an admin); this is the narrower rule on top of it.
const ZAAL_FID = 19640;
const ZAAL_ADDRESS = "0x7234c36a71ec237c2ae7698e8916e0735001e9af";

function authorize(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return { response: denied };
  const claims = sessionClaims(req);
  if (!claims) {
    return { response: NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401, headers: { "cache-control": "no-store" } }) };
  }
  if (claims.fid !== ZAAL_FID && claims.address?.toLowerCase() !== ZAAL_ADDRESS) {
    return { response: NextResponse.json({ ok: false, error: "Zaal only" }, { status: 403, headers: { "cache-control": "no-store" } }) };
  }
  return { claims };
}

export async function GET(req: NextRequest) {
  const auth = authorize(req);
  if (auth.response) return auth.response;
  try {
    const db = getServiceClient();
    const [{ data: setting, error: settingError }, { data: changes, error: changesError }] = await Promise.all([
      db.from("admin_settings").select("setting_value, updated_at, updated_by").eq("setting_key", "testflight_url").maybeSingle(),
      db.from("admin_setting_changes").select("old_value, new_value, changed_by, changed_at").eq("setting_key", "testflight_url").order("changed_at", { ascending: false }).limit(20),
    ]);
    if (settingError) throw settingError;
    if (changesError) throw changesError;
    return ok({ testflightUrl: setting?.setting_value ?? null, updatedAt: setting?.updated_at ?? null, changes: changes ?? [] });
  } catch (err) { return serverError(err, "admin.settings.GET"); }
}

export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  const auth = authorize(req);
  if (auth.response) return auth.response;
  try {
    const body: unknown = await req.json().catch(() => undefined);
    if (body === undefined) return badRequest("Invalid JSON");
    const parsed = input.safeParse(body);
    if (!parsed.success) return badRequest("Invalid input");
    const raw = parsed.data.testflightUrl?.trim() || undefined;
    if (raw && !iosBetaUrl(raw)) return badRequest("Use a public testflight.apple.com/join link, or leave it blank to turn the link off.");
    const value = raw ? iosBetaUrl(raw) : null;
    const db = getServiceClient();
    const { error } = await db.from("admin_settings").upsert({ setting_key: "testflight_url", setting_value: value, updated_by: String(auth.claims?.fid ?? auth.claims?.address) }, { onConflict: "setting_key" });
    if (error) throw error;
    return ok({ testflightUrl: value });
  } catch (err) { return serverError(err, "admin.settings.POST"); }
}
