import { createPublicKey, verify as cryptoVerify, type JsonWebKey } from "node:crypto";
import { googleWebClientId } from "@/lib/google-web";

// Native Google sign-in for the iPhone app (ORD-1337). Google refuses its web sign-in
// inside an app WebView, so the app shows Google's own sheet and hands the ID token it
// gets back to POST /api/auth/google/native.
//
// Like native Apple (lib/apple-native.ts), this token comes from the phone, not from
// Google's token endpoint in exchange for our secret, so its signature IS checked here,
// against Google's published keys, with issuer, audience, expiry, age and nonce.
// Google's `sub` is the same for the web client and the iOS client of one Cloud project,
// so one Google user is one Sparkz account on the web and in the app.
//
// The website uses the same check with its own public client id (lib/google-web.ts).
//
// Needs public client ids only; no secret. Server-only.

export const GOOGLE_ISSUERS: readonly string[] = ["https://accounts.google.com", "accounts.google.com"];
export const GOOGLE_KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
export const GOOGLE_NONCE_COOKIE = "sparkz_google_nonce";
export const MAX_TOKEN_AGE_SECONDS = 10 * 60;
export const MAX_CLOCK_SKEW_SECONDS = 60;

function iosClientId(): string | null {
  return process.env.SPARKZ_GOOGLE_IOS_CLIENT_ID?.trim() || null;
}

/** Our own client ids: the only audiences an ID token may name. */
export function googleTokenAudiences(): string[] {
  return [iosClientId(), googleWebClientId()].filter((id): id is string => id !== null);
}

// The iPhone app's Google button: off until the iOS client id is set.
export function googleNativeEnabled(): boolean {
  return iosClientId() !== null;
}

// The route that checks ID tokens: on with either client id, 404 with neither.
export function googleTokenEnabled(): boolean {
  return googleTokenAudiences().length > 0;
}

type GoogleJwk = JsonWebKey & { kid?: string; alg?: string };
export type GoogleKeyFetcher = () => Promise<GoogleJwk[]>;

let cachedKeys: { keys: GoogleJwk[]; until: number } | null = null;

const realFetcher: GoogleKeyFetcher = async () => {
  const now = Date.now();
  if (cachedKeys && cachedKeys.until > now) return cachedKeys.keys;
  const res = await fetch(GOOGLE_KEYS_URL, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Google keys answered ${res.status}`);
  const body = (await res.json().catch(() => null)) as { keys?: unknown } | null;
  const keys = Array.isArray(body?.keys) ? (body.keys as GoogleJwk[]) : [];
  if (keys.length === 0) throw new Error("Google keys empty");
  cachedKeys = { keys, until: now + 60 * 60 * 1000 };
  return keys;
};

let fetchKeys: GoogleKeyFetcher = realFetcher;

// Tests only: serve Google's keys without the network. Pass null to restore.
export function setGoogleKeysForTests(fn: GoogleKeyFetcher | null): void {
  fetchKeys = fn ?? realFetcher;
  cachedKeys = null;
}

function decodePart(part: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export type GoogleTokenCheck =
  | { ok: true; subject: string }
  | { ok: false; reason: "malformed" | "signature" | "issuer" | "audience" | "expired" | "nonce" | "subject" };

// Check an ID token from the native sheet. `expectedNonce` is the nonce this server
// issued for the attempt (Google puts the nonce it was given into the token as is). A
// key-fetch failure throws (the route answers 500); everything about the token itself is
// a plain refusal.
export async function verifyGoogleIdToken(
  token: string,
  expectedNonce: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<GoogleTokenCheck> {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((p) => p.length === 0)) return { ok: false, reason: "malformed" };
  const [h, p, s] = parts;
  const header = decodePart(h);
  const claims = decodePart(p);
  if (!header || !claims) return { ok: false, reason: "malformed" };
  if (header.alg !== "RS256" || typeof header.kid !== "string") return { ok: false, reason: "signature" };

  const keys = await fetchKeys();
  const jwk = keys.find((k) => k.kid === header.kid && k.kty === "RSA");
  if (!jwk) return { ok: false, reason: "signature" };
  let good = false;
  try {
    const key = createPublicKey({ key: { kty: jwk.kty, n: jwk.n, e: jwk.e } as JsonWebKey, format: "jwk" });
    good = cryptoVerify("RSA-SHA256", Buffer.from(`${h}.${p}`), key, Buffer.from(s, "base64url"));
  } catch {
    good = false;
  }
  if (!good) return { ok: false, reason: "signature" };

  if (typeof claims.iss !== "string" || !GOOGLE_ISSUERS.includes(claims.iss)) return { ok: false, reason: "issuer" };
  // Google sends aud as one string. An array (which could also list a stranger's client)
  // is refused outright.
  if (typeof claims.aud !== "string" || !googleTokenAudiences().includes(claims.aud)) {
    return { ok: false, reason: "audience" };
  }
  if (typeof claims.exp !== "number" || !Number.isFinite(claims.exp) || claims.exp <= nowSeconds) {
    return { ok: false, reason: "expired" };
  }
  if (
    typeof claims.iat !== "number" ||
    !Number.isFinite(claims.iat) ||
    claims.iat > nowSeconds + MAX_CLOCK_SKEW_SECONDS ||
    claims.exp <= claims.iat ||
    nowSeconds - claims.iat > MAX_TOKEN_AGE_SECONDS
  ) {
    return { ok: false, reason: "expired" };
  }
  if (typeof claims.nonce !== "string" || claims.nonce !== expectedNonce) return { ok: false, reason: "nonce" };
  if (typeof claims.sub !== "string" || claims.sub.length === 0 || claims.sub.length > 255) {
    return { ok: false, reason: "subject" };
  }
  return { ok: true, subject: claims.sub };
}
