import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { privateNoStore } from "@/lib/blocked-by-owner";
import { boosterId } from "@/lib/boost-state";
import { forbidCrossSite, ok, serverError, zodError } from "@/lib/http";
import { sessionClaims } from "@/lib/session";
import { getServiceClient } from "@/lib/supabase/server";

const bodySchema = z.object({ show_as_backer: z.boolean() });

function signedOut() {
  return NextResponse.json({ ok: false, error: "Sign in to manage backer visibility" }, { status: 401 });
}

export async function GET(req: NextRequest) {
  try {
    const backerId = boosterId(sessionClaims(req));
    if (!backerId) return privateNoStore(signedOut());
    const { data, error } = await getServiceClient().from("backer_visibility")
      .select("show_as_backer")
      .eq("backer_id", backerId)
      .maybeSingle();
    if (error) throw error;
    return privateNoStore(ok({ show_as_backer: data?.show_as_backer ?? null }));
  } catch (err) {
    return privateNoStore(serverError(err, "me.backer-visibility.GET"));
  }
}

export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const backerId = boosterId(sessionClaims(req));
    if (!backerId) return privateNoStore(signedOut());
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return privateNoStore(zodError(parsed.error));

    const { show_as_backer } = parsed.data;
    const { error } = await getServiceClient().from("backer_visibility").upsert({
      backer_id: backerId,
      show_as_backer,
      updated_at: new Date().toISOString(),
    }, { onConflict: "backer_id" });
    if (error) throw error;
    return privateNoStore(ok({ show_as_backer }));
  } catch (err) {
    return privateNoStore(serverError(err, "me.backer-visibility.POST"));
  }
}
