// Browser-side calls for the creator session (server: lib/session.ts + /api/auth/*).
// auth-kit's own "signed in" state lives only in the browser and proves nothing to
// the server; these turn a Farcaster proof into the httpOnly server session.

import { GOOGLE_ATTEMPT_KEY, googleAuthorizeUrl, type GoogleAttempt } from "@/lib/google-web";

type Json = {
  ok: boolean;
  data?: { fid?: number | null; nonce?: string; address?: string | null; admin?: boolean };
  error?: string;
  /** Email start only: a code for this address is already out (the per-address limit). */
  enterCode?: boolean;
};

async function call(path: string, init?: RequestInit): Promise<Json> {
  const r = await fetch(path, { credentials: "include", ...init });
  return (await r.json().catch(() => ({ ok: false }))) as Json;
}

// The verified session FID, or null when there is no server session.
export async function currentFid(): Promise<number | null> {
  const j = await call("/api/auth/me");
  return j.ok ? (j.data?.fid ?? null) : null;
}

// The verified session's wallet address (SIWE admin door, or the App Review sign-in),
// or null when there is none or the session is a Farcaster one.
export async function currentAddress(): Promise<string | null> {
  const j = await call("/api/auth/me");
  return j.ok ? (j.data?.address ?? null) : null;
}

// Is the App Review sign-in on (SPARKZ_REVIEW_CODE set on the server)? Off almost always.
export async function reviewSignInOn(): Promise<boolean> {
  const r = await fetch("/api/auth/review", { credentials: "include" }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { ok?: boolean; data?: { enabled?: boolean } } | null;
  return Boolean(j?.ok && j.data?.enabled);
}

// App Review door: exchange the review code for the server session. Returns null on
// success, or the server's error message.
export async function reviewSignIn(code: string): Promise<string | null> {
  const j = await call("/api/auth/review", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
  });
  return j.ok ? null : (j.error ?? "Sign-in failed");
}

// The verified session's admin status (Farcaster FID or SIWE address on the allowlist).
export async function currentAdmin(): Promise<boolean> {
  const j = await call("/api/auth/me");
  return Boolean(j.ok && j.data?.admin);
}

// Admin door: exchange a signed Sign-In with Ethereum message for the server session.
// Returns null on success, or the server's error message.
export async function exchangeSiwe(message: string, signature: string): Promise<string | null> {
  const j = await call("/api/auth/siwe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, signature }),
  });
  return j.ok ? null : (j.error ?? "Sign-in failed");
}

// Server-issued nonce for auth-kit's SignInButton (`nonce` prop).
export async function fetchNonce(): Promise<string> {
  const j = await call("/api/auth/nonce");
  if (!j.ok || !j.data?.nonce) throw new Error("could not start sign-in");
  return j.data.nonce;
}

// Web door: exchange auth-kit's signed SIWF message for the server session.
export async function exchangeSiwf(message: string, signature: string): Promise<number | null> {
  const j = await call("/api/auth/siwf", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, signature }),
  });
  return j.ok ? (j.data?.fid ?? null) : null;
}

// Mini-app door: Quick Auth JWT -> server session. Returns null outside a Farcaster
// client (the caller falls back to the web door) or if the user declines.
export async function miniAppSignIn(): Promise<number | null> {
  const { sdk } = await import("@farcaster/miniapp-sdk");
  if (!(await sdk.isInMiniApp())) return null;
  const { token } = await sdk.quickAuth.getToken();
  const j = await call("/api/auth/quick", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
  });
  return j.ok ? (j.data?.fid ?? null) : null;
}

export async function inMiniApp(): Promise<boolean> {
  try {
    const { sdk } = await import("@farcaster/miniapp-sdk");
    return await sdk.isInMiniApp();
  } catch {
    return false;
  }
}

export async function signOut(): Promise<void> {
  await call("/api/auth/logout", { method: "POST" });
}

// The session's Sparkz account id (Apple, Google, GitHub or email sign-in), or null.
export async function currentAccountId(): Promise<string | null> {
  const r = await fetch("/api/auth/me", { credentials: "include" }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { ok?: boolean; data?: { accountId?: unknown } } | null;
  return j?.ok && typeof j.data?.accountId === "string" ? j.data.accountId : null;
}

export type OtherProvider = "apple" | "google" | "github" | "email";

export interface SignInOptions {
  providers: Record<OtherProvider, boolean>;
  linked: { provider: string; label: string | null }[];
  /** True when the server accepts native Google sign-in (the iPhone app). */
  googleNative?: boolean;
  /** The website's Google client id, when Google runs without a secret (lib/google-web.ts). */
  googleWeb?: string;
}

// Which ways beyond Farcaster and a wallet are switched on, and which this person has
// linked (GET /api/auth/providers). Everything off when the server cannot be reached.
export async function signInOptions(): Promise<SignInOptions> {
  const off: SignInOptions = { providers: { apple: false, google: false, github: false, email: false }, linked: [] };
  const r = await fetch("/api/auth/providers", { credentials: "include" }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { ok?: boolean; data?: Partial<SignInOptions> } | null;
  if (!j?.ok || !j.data?.providers) return off;
  return {
    providers: { ...off.providers, ...j.data.providers },
    linked: Array.isArray(j.data.linked) ? j.data.linked : [],
    googleNative: j.data.googleNative === true,
    ...(typeof j.data.googleWeb === "string" ? { googleWeb: j.data.googleWeb } : {}),
  };
}

// Go to Google to pick an account (lib/google-web.ts). Returns only on failure.
export async function googleWebStart(clientId: string, link: boolean, next?: string): Promise<string | null> {
  const j = await call("/api/auth/google/native");
  const nonce = j.data?.nonce;
  if (!j.ok || typeof nonce !== "string") return j.error ?? "Could not start Google sign-in.";
  const state = crypto.randomUUID();
  try {
    const attempt: GoogleAttempt = { state, link, next: next ?? null };
    sessionStorage.setItem(GOOGLE_ATTEMPT_KEY, JSON.stringify(attempt));
  } catch {
    return "This browser blocks storage, so Google sign-in cannot finish.";
  }
  window.location.assign(googleAuthorizeUrl({ clientId, origin: window.location.origin, nonce, state }));
  return null;
}

// Sign in, or (link) add Google, with the ID token Google sent back. Null on success.
export async function googleTokenSignIn(idToken: string, link: boolean): Promise<string | null> {
  const j = await call("/api/auth/google/native", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(link ? { idToken, link: true } : { idToken }),
  }).catch(() => null);
  return j?.ok ? null : (j?.error ?? "Sign-in failed. Try again.");
}

// Email a sign-in code. error is null when sent, or the server's error message.
// enterCode says whether to show the code entry: after a send, and when the address has
// hit its limit, because the person may already hold a code.
export async function emailCodeStart(email: string): Promise<{ error: string | null; enterCode: boolean }> {
  const j = await call("/api/auth/email/start", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (j.ok) return { error: null, enterCode: true };
  return { error: j.error ?? "Could not send the code", enterCode: j.enterCode === true };
}

// Check the emailed code: sign in, or (link) add the email to this account. Null on
// success, or the server's error message.
export async function emailCodeVerify(email: string, code: string, link: boolean): Promise<string | null> {
  const j = await call("/api/auth/email/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(link ? { email, code, link: true } : { email, code }),
  });
  return j.ok ? null : (j.error ?? "Sign-in failed");
}
