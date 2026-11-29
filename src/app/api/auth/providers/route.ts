import type { NextRequest } from "next/server";
import { ok, serverError } from "@/lib/http";
import { sessionClaims } from "@/lib/session";
import { enabledProviders } from "@/lib/sign-in-providers";
import { linkedMethods } from "@/lib/accounts";

export const dynamic = "force-dynamic";

// GET /api/auth/providers - which sign-in ways beyond Farcaster and a wallet are switched
// on (each is off until its env vars are set, lib/sign-in-providers.ts), and, for a
// signed-in person, the ways already linked to their account. The Me page draws its
// buttons from this, so a provider with no keys never shows a button.
export async function GET(req: NextRequest) {
  try {
    const providers = enabledProviders();
    const anyOn = providers.apple || providers.google || providers.github || providers.email;
    const claims = sessionClaims(req);
    // No database read while every provider is off, or for a signed-out visitor.
    const linked = anyOn && claims ? await linkedMethods(claims) : [];
    return ok({ providers, linked });
  } catch (err) {
    return serverError(err, "auth.providers.GET");
  }
}
