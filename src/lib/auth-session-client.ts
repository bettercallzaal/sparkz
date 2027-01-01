import { boosterIds } from "@/lib/boost-state";

// Browser-side calls for the creator session (server: lib/session.ts + /api/auth/*).
// auth-kit's own "signed in" state lives only in the browser and proves nothing to
// the server; these turn a Farcaster proof into the httpOnly server session.

import { forgetLastPage } from "@/lib/last-page";
import { GOOGLE_ATTEMPT_KEY, googleAuthorizeUrl, type GoogleAttempt } from "@/lib/google-web";
import { SIGNED_IN_COOKIE } from "@/lib/sign-in-results";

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
  if (j.ok) sessionChanged();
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
  if (j.ok) sessionChanged();
  return j.ok ? null : (j.error ?? "Sign-in failed");
}

// The wallets on the signed-in person's account (/api/auth/wallet), or null when they could
// not be read, which is not the same as having none.
type WalletsReply = { ok: boolean; data?: { wallets?: string[] }; error?: string };
export async function accountWallets(): Promise<string[] | null> {
  const j = (await call("/api/auth/wallet").catch(() => ({ ok: false }))) as WalletsReply;
  return j.ok ? (j.data?.wallets ?? []) : null;
}

// Add or remove one. Returns the new list, or the sentence to show.
async function changeWallets(method: "POST" | "DELETE", body: object): Promise<string[] | string> {
  const j = (await call("/api/auth/wallet", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => ({ ok: false }))) as WalletsReply;
  if (!j.ok) return j.error ?? "That did not go through. Try again.";
  sessionChanged();
  return j.data?.wallets ?? [];
}
export const addWallet = (message: string, signature: string) => changeWallets("POST", { message, signature });
export const removeWallet = (address: string) => changeWallets("DELETE", { address });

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
  if (j.ok) sessionChanged();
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
  if (j.ok) sessionChanged();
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
  try {
    await call("/api/auth/logout", { method: "POST" });
  } finally {
    // Even when the server cannot be reached: this may be a shared device.
    clearBacked();
    // The iPhone app must not reopen the last person's page for the next one.
    forgetLastPage();
    // Stamped here too, so a back still in flight does not save its list again.
    sessionChanged();
  }
}

// Songs backed from this browser, one list per account id: BACKED_KEY:<id> (SongchainnSongs.tsx).
export const BACKED_KEY = "sparkz:backed-songs";

function backedKeys(): string[] {
  try {
    const all = Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i));
    return all.filter((k): k is string => !!k?.startsWith(`${BACKED_KEY}:`));
  } catch {
    return [];
  }
}

// Remove the lists of everyone but `keep` (the ids of whoever is signed in now), so the next
// person on a shared device cannot read what another account backed.
export function clearBacked(keep: string[] = []) {
  const kept = keep.map((id) => `${BACKED_KEY}:${id}`);
  try {
    // The list from before lists had an account id belongs to nobody.
    window.localStorage.removeItem(BACKED_KEY);
    for (const k of backedKeys()) if (!kept.includes(k)) window.localStorage.removeItem(k);
  } catch {}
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
  if (j?.ok) sessionChanged();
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
  if (j.ok) sessionChanged();
  return j.ok ? null : (j.error ?? "Sign-in failed");
}

let backerIdsInFlight: Promise<string[] | null> | null = null;

// Every id the signed-in person backs under (lib/boost-state.ts): [] when signed out, null
// when the session could not be read. Buttons that ask at the same moment share one request;
// nothing is kept afterwards, because the account can change without a page load.
export function currentBackerIds(): Promise<string[] | null> {
  if (backerIdsInFlight) return backerIdsInFlight;
  const asked: Promise<string[] | null> = fetch("/api/auth/me", { credentials: "include" })
    .then((r) => r.json())
    .then((j) => {
      const ids = j?.ok && j.data ? boosterIds(j.data) : null;
      // Only a read that is still current may say whose lists go.
      if (ids && backerIdsInFlight === asked) clearBacked(ids);
      return ids;
    })
    .catch(() => null)
    .finally(() => {
      if (backerIdsInFlight === asked) backerIdsInFlight = null;
    });
  return (backerIdsInFlight = asked);
}

// Set in this browser when the session changes, to tell other tabs. Holds only a time.
const SESSION_CHANGED = "sparkz:session-changed";

// When the session last changed in this browser, in any tab. Compare two reads to tell
// whether there was a sign-in or sign-out in between.
export function sessionStamp(): string | null {
  try {
    return window.localStorage.getItem(SESSION_CHANGED);
  } catch {
    return null;
  }
}

// An Apple or GitHub sign-in on the web comes back as a redirect, which no call above sees.
// The callback leaves a short-lived marker (lib/sign-in-results.ts); the first page to read it
// stamps the change, so other tabs hear of it.
export function noteRedirectSignIn() {
  try {
    if (!document.cookie.split("; ").includes(`${SIGNED_IN_COOKIE}=1`)) return;
    document.cookie = `${SIGNED_IN_COOKIE}=; Max-Age=0; Path=/`;
  } catch {
    return;
  }
  sessionChanged();
}

// Called after every sign-in and sign-out, including the ones that reload the page: another
// tab may have a back in flight.
export function sessionChanged() {
  // A read already on its way may answer for the old session.
  backerIdsInFlight = null;
  try {
    window.dispatchEvent(new Event(SESSION_CHANGED));
    window.localStorage.setItem(SESSION_CHANGED, String(Date.now()));
  } catch {}
  // A sign-in may be a different account, on a page with no Back button to notice.
  if (backedKeys().length) void currentBackerIds();
}

// The last other-tab change acted on: every listener is handed the same event.
let heard: Event | null = null;

// Hear about a sign-in or sign-out, in this tab or another. Returns the unsubscribe.
export function onSessionChange(listener: () => void): () => void {
  const fromOtherTab = (e: Event) => {
    if ((e as StorageEvent).key !== SESSION_CHANGED) return;
    // A read already on its way may answer for the old session. Dropped once per change,
    // so the listeners still share the new read.
    if (e !== heard) {
      heard = e;
      backerIdsInFlight = null;
    }
    listener();
  };
  window.addEventListener(SESSION_CHANGED, listener);
  window.addEventListener("storage", fromOtherTab);
  return () => {
    window.removeEventListener(SESSION_CHANGED, listener);
    window.removeEventListener("storage", fromOtherTab);
  };
}
