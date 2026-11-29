import { Apple, GitHub, Google, decodeIdToken, generateCodeVerifier, generateState } from "arctic";
import { canonicalOrigin } from "@/lib/origin";
import type { SignInResult } from "@/lib/sign-in-results";

export type { SignInResult };

// Sign in with Apple, Google and GitHub (ORD-1045 item 1), through arctic
// (pilcrowOnPaper/arctic, MIT), a small OAuth 2.0 client with no session of its own: the
// session stays the one Sparkz cookie in lib/session.ts.
//
// Every provider ships OFF. It turns on only when all of its env vars are set on the
// server; until then GET /api/auth/providers leaves its button out and its routes answer
// 404. The names are listed in PROVIDER_ENV below; the values live in Vercel, never here.
//
// Server-only: the client secrets and the Apple key are read here and nowhere else.

export const OAUTH_PROVIDERS = ["apple", "google", "github"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export const PROVIDER_ENV: Record<OAuthProvider | "email", readonly string[]> = {
  apple: ["SPARKZ_APPLE_CLIENT_ID", "SPARKZ_APPLE_TEAM_ID", "SPARKZ_APPLE_KEY_ID", "SPARKZ_APPLE_PRIVATE_KEY"],
  google: ["SPARKZ_GOOGLE_CLIENT_ID", "SPARKZ_GOOGLE_CLIENT_SECRET"],
  github: ["SPARKZ_GITHUB_CLIENT_ID", "SPARKZ_GITHUB_CLIENT_SECRET"],
  email: ["RESEND_API_KEY", "SPARKZ_EMAIL_FROM"],
};

function env(name: string): string | null {
  const v = process.env[name]?.trim();
  return v ? v : null;
}

export function providerEnabled(provider: OAuthProvider | "email"): boolean {
  return PROVIDER_ENV[provider].every((name) => env(name) !== null);
}

export interface EnabledProviders {
  apple: boolean;
  google: boolean;
  github: boolean;
  email: boolean;
}

export function enabledProviders(): EnabledProviders {
  return {
    apple: providerEnabled("apple"),
    google: providerEnabled("google"),
    github: providerEnabled("github"),
    email: providerEnabled("email"),
  };
}

export function callbackUrl(provider: OAuthProvider): string {
  return `${canonicalOrigin()}/api/auth/oauth/${provider}/callback`;
}

// The .p8 key from Apple as PKCS#8 bytes. Accepts the PEM text, with real newlines or the
// "\n" escapes a one-line env value tends to have.
function applePrivateKey(pem: string): Uint8Array {
  const body = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\s+/g, "");
  return new Uint8Array(Buffer.from(body, "base64"));
}

function client(provider: OAuthProvider): Apple | Google | GitHub | null {
  if (!providerEnabled(provider)) return null;
  const redirect = callbackUrl(provider);
  if (provider === "apple") {
    return new Apple(
      env("SPARKZ_APPLE_CLIENT_ID") as string,
      env("SPARKZ_APPLE_TEAM_ID") as string,
      env("SPARKZ_APPLE_KEY_ID") as string,
      applePrivateKey(env("SPARKZ_APPLE_PRIVATE_KEY") as string),
      redirect,
    );
  }
  if (provider === "google") {
    return new Google(env("SPARKZ_GOOGLE_CLIENT_ID") as string, env("SPARKZ_GOOGLE_CLIENT_SECRET") as string, redirect);
  }
  return new GitHub(env("SPARKZ_GITHUB_CLIENT_ID") as string, env("SPARKZ_GITHUB_CLIENT_SECRET") as string, redirect);
}

export interface AuthorizationStart {
  url: URL;
  state: string;
  /** PKCE verifier (Google); null for providers that do not use one here. */
  codeVerifier: string | null;
}

// Where to send the person to sign in. No scopes for Apple and GitHub: Sparkz needs only
// the provider's stable user id, and Apple sends that back with a plain GET redirect only
// when no name or email is asked for. Google asks for "openid" alone, for the same id.
export function startAuthorization(provider: OAuthProvider): AuthorizationStart | null {
  const c = client(provider);
  if (!c) return null;
  const state = generateState();
  if (c instanceof Google) {
    const codeVerifier = generateCodeVerifier();
    return { url: c.createAuthorizationURL(state, codeVerifier, ["openid"]), state, codeVerifier };
  }
  return { url: c.createAuthorizationURL(state, []), state, codeVerifier: null };
}

function idTokenSubject(idToken: string, issuers: readonly string[], audience: string): string | null {
  // The ID token comes straight from the provider's token endpoint over TLS, in exchange
  // for our client secret, so its signature is not re-checked here (OpenID Connect Core
  // 3.1.3.7). Issuer, audience and expiry still are.
  const claims = decodeIdToken(idToken) as { iss?: unknown; aud?: unknown; sub?: unknown; exp?: unknown };
  if (typeof claims.iss !== "string" || !issuers.includes(claims.iss)) return null;
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(audience)) return null;
  if (typeof claims.exp === "number" && claims.exp < Math.floor(Date.now() / 1000)) return null;
  if (typeof claims.sub !== "string" || claims.sub.length === 0 || claims.sub.length > 255) return null;
  return claims.sub;
}

async function githubUserId(accessToken: string): Promise<string | null> {
  const res = await fetch("https://api.github.com/user", {
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/vnd.github+json", "user-agent": "Sparkz" },
  });
  if (!res.ok) return null;
  const user = (await res.json().catch(() => null)) as { id?: unknown } | null;
  return typeof user?.id === "number" && Number.isInteger(user.id) && user.id > 0 ? String(user.id) : null;
}

export type CodeExchange = (provider: OAuthProvider, code: string, codeVerifier: string | null) => Promise<string | null>;

// Trade the callback's code for the provider's stable user id. Null when the provider
// refuses the code or the answer does not check out; the caller shows a plain error.
const realExchange: CodeExchange = async (provider, code, codeVerifier) => {
  const c = client(provider);
  if (!c) return null;
  if (c instanceof Google) {
    if (!codeVerifier) return null;
    const tokens = await c.validateAuthorizationCode(code, codeVerifier);
    return idTokenSubject(
      tokens.idToken(),
      ["https://accounts.google.com", "accounts.google.com"],
      env("SPARKZ_GOOGLE_CLIENT_ID") as string,
    );
  }
  if (c instanceof Apple) {
    const tokens = await c.validateAuthorizationCode(code);
    return idTokenSubject(tokens.idToken(), ["https://appleid.apple.com"], env("SPARKZ_APPLE_CLIENT_ID") as string);
  }
  const tokens = await c.validateAuthorizationCode(code);
  return githubUserId(tokens.accessToken());
};

let exchange: CodeExchange = realExchange;

// Tests only: answer the code exchange without calling a provider. Pass null to restore.
export function setCodeExchangeForTests(fn: CodeExchange | null): void {
  exchange = fn ?? realExchange;
}

export function exchangeCode(provider: OAuthProvider, code: string, codeVerifier: string | null): Promise<string | null> {
  return exchange(provider, code, codeVerifier);
}

// The signed, 10-minute cookie that carries one OAuth sign-in from its start to its
// callback: provider, state, PKCE verifier, and (for "add a way to sign in") the session
// it was started from. The callback reads this cookie, never the session cookie, because
// the callback is a cross-site navigation back from the provider and lib/session.ts treats
// cross-site requests as having no session.
export const OAUTH_STATE_COOKIE = "sparkz_oauth";
export const OAUTH_STATE_MAX_AGE = 10 * 60;

// Where a finished or failed OAuth sign-in lands: the Me page, with a short result code it
// turns into a plain sentence (lib/sign-in-results.ts). Always the canonical origin, never
// one taken from the request.

export function signInResultUrl(result: SignInResult): URL {
  const url = new URL("/profile", canonicalOrigin());
  url.searchParams.set("signin", result);
  return url;
}
