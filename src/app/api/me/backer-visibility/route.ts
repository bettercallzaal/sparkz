import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { sessionClaims } from "@/lib/session";
import { ok, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { personKeys, readBackerSettings } from "@/lib/backer-display";

export const dynamic = "force-dynamic";

// "Show me as a backer" (ORD-1710, migration 0021). For the session identity only; no
// body names the person.
//   GET   -> { show_as_backer: boolean }  the saved choice, or true (the default) when none.
//   POST  { show_as_backer } -> saves it under every id this person holds (FID, wallet,
//         account), so it survives linking one to another.
const SIGN_IN = "Sign in to change this";
const bodySchema = z.object({ show_as_backer: z.boolean() });

function noStore(res: NextResponse) {
  res.headers.set("cache-control", "private, no-store");
  return res;
}

export async function GET(req: NextRequest) {
  try {
    const keys = personKeys(sessionClaims(req));
    if (keys.length === 0) return noStore(NextResponse.json({ ok: false, error: SIGN_IN }, { status: 401 }));
    const saved = await readBackerSettings(keys);
    // Any "no" wins over a "yes" stored under another of their ids.
    const values = [...saved.values()];
    return noStore(ok({ show_as_backer: values.length === 0 ? true : !values.includes(false) }));
  } catch (err) {
    return noStore(serverError(err, "me.backer-visibility.GET"));
  }
}

export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const keys = personKeys(sessionClaims(req));
    if (keys.length === 0) return noStore(NextResponse.json({ ok: false, error: SIGN_IN }, { status: 401 }));
    const body = await req.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) return zodError(parsed.error);

    const supabase = getServiceClient();
    for (const key of keys) {
      const { data, error } = await supabase
        .from("backer_display")
        .update({ show_as_backer: parsed.data.show_as_backer, updated_at: new Date().toISOString() })
        .eq("person_id", key)
        .select("person_id");
      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0) {
        const { error: insErr } = await supabase
          .from("backer_display")
          .insert({ person_id: key, show_as_backer: parsed.data.show_as_backer });
        // A second tap at once: the row now exists, so the choice is saved.
        if (insErr && insErr.code !== "23505") throw insErr;
      }
    }
    return noStore(ok({ show_as_backer: parsed.data.show_as_backer }));
  } catch (err) {
    return noStore(serverError(err, "me.backer-visibility.POST"));
  }
}
