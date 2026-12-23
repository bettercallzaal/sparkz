import type { NextRequest } from "next/server";
import { ok, serverError } from "@/lib/http";
import { sessionClaims } from "@/lib/session";
import { enabledProviders } from "@/lib/sign-in-providers";
import { googleNativeEnabled, googleTokenEnabled } from "@/lib/google-native";
import { googleWebClientId } from "@/lib/google-web";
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
    const linked = (anyOn || googleTokenEnabled()) && claims ? await linkedMethods(claims) : [];
    // Present only when on: the iPhone app shows its native Google button only then.
    // The website's Google button without a client secret, when the usual one is off.
    const googleWeb = providers.google ? null : googleWebClientId();
    return ok({
      providers,
      linked,
      ...(googleNativeEnabled() ? { googleNative: true } : {}),
      ...(googleWeb ? { googleWeb } : {}),
    });
  } catch (err) {
    return serverError(err, "auth.providers.GET");
  }
}
