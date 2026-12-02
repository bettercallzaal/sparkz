import { createHash, createPublicKey, randomBytes, verify as cryptoVerify, type JsonWebKey } from "node:crypto";

// Native Sign in with Apple for the iPhone app (ORD-1178 step 1).
//
// The app shows Apple's own sheet (ios/App/App/SparkzAppleSignIn.swift) and hands the
// identity token it gets back to POST /api/auth/apple/native. Unlike the web flow
// (lib/sign-in-providers.ts), this token does not come from Apple's token endpoint in
// exchange for our secret: it comes from the phone. So its signature IS checked here,
// against Apple's published keys, together with issuer, audience, expiry, age and nonce.
//
// No secret is needed for this check, only Apple's public keys, which is why native
// sign-in needs no Apple key on the server. Server-only (node:crypto).

export const APPLE_ISSUER = "https://appleid.apple.com";
export const APPLE_KEYS_URL = "https://appleid.apple.com/auth/keys";

// The iPhone app's bundle id (capacitor.config.ts appId). A native token's audience is
// the bundle id; a web token's is the Services ID (SPARKZ_APPLE_CLIENT_ID). Both are
// accepted so one Apple user is one Sparkz account on the web and in the app.
export const APP_BUNDLE_ID = "com.trysparkz.app";

// A token older than this is refused even if Apple's own expiry is later: the app sends
// it straight after the sheet closes.
export const MAX_TOKEN_AGE_SECONDS = 10 * 60;

export const APPLE_NONCE_COOKIE = "sparkz_apple_nonce";
export const APPLE_NONCE_MAX_AGE = 10 * 60;

export function newNonce(): string {
  return randomBytes(32).toString("base64url");
}

// The app passes Apple the SHA-256 of the nonce (hex), as Apple recommends; the token
// carries that hash back.
export function nonceHash(nonce: string): string {
  return createHash("sha256").update(nonce).digest("hex");
}

export function appleAudiences(): string[] {
  const web = process.env.SPARKZ_APPLE_CLIENT_ID?.trim();
  return web ? [APP_BUNDLE_ID, web] : [APP_BUNDLE_ID];
}

type AppleJwk = JsonWebKey & { kid?: string; alg?: string };
export type AppleKeyFetcher = () => Promise<AppleJwk[]>;

let cachedKeys: { keys: AppleJwk[]; until: number } | null = null;

const realFetcher: AppleKeyFetcher = async () => {
  const now = Date.now();
  if (cachedKeys && cachedKeys.until > now) return cachedKeys.keys;
  const res = await fetch(APPLE_KEYS_URL, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Apple keys answered ${res.status}`);
  const body = (await res.json().catch(() => null)) as { keys?: unknown } | null;
  const keys = Array.isArray(body?.keys) ? (body.keys as AppleJwk[]) : [];
  if (keys.length === 0) throw new Error("Apple keys empty");
  cachedKeys = { keys, until: now + 60 * 60 * 1000 };
  return keys;
};

let fetchKeys: AppleKeyFetcher = realFetcher;

// Tests only: serve Apple's keys without the network. Pass null to restore.
export function setAppleKeysForTests(fn: AppleKeyFetcher | null): void {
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

export type AppleTokenCheck =
  | { ok: true; subject: string }
  | { ok: false; reason: "malformed" | "signature" | "issuer" | "audience" | "expired" | "nonce" | "subject" };

// Check an identity token from the native sheet. `expectedNonceHash` is nonceHash() of
// the nonce this server issued for the attempt. A key-fetch failure throws (the route
// answers 500); everything about the token itself is a plain refusal.
export async function verifyAppleIdentityToken(
  token: string,
  expectedNonceHash: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<AppleTokenCheck> {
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

  if (claims.iss !== APPLE_ISSUER) return { ok: false, reason: "issuer" };
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const allowed = appleAudiences();
  if (!aud.some((a) => typeof a === "string" && allowed.includes(a))) return { ok: false, reason: "audience" };
  if (typeof claims.exp !== "number" || claims.exp < nowSeconds) return { ok: false, reason: "expired" };
  if (typeof claims.iat !== "number" || nowSeconds - claims.iat > MAX_TOKEN_AGE_SECONDS) {
    return { ok: false, reason: "expired" };
  }
  if (typeof claims.nonce !== "string" || claims.nonce !== expectedNonceHash) return { ok: false, reason: "nonce" };
  if (typeof claims.sub !== "string" || claims.sub.length === 0 || claims.sub.length > 255) {
    return { ok: false, reason: "subject" };
  }
  return { ok: true, subject: claims.sub };
}
