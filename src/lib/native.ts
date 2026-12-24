import { Capacitor } from "@capacitor/core";
import { sessionChanged } from "@/lib/auth-session-client";

// Native extras for the iPhone app (the Capacitor shell that loads trysparkz.com):
// the system share sheet and haptics. Every helper is a no-op on the website and on
// an older TestFlight build that lacks the plugin, so callers keep their web path.

export function isNativeIos(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";
  } catch {
    return false;
  }
}

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  } catch {
    return false;
  }
}

// The share plugin rejects when the person closes the sheet without sharing. That is
// still a handled share: the caller must not open its own menu on top of it.
export function shareWasCancelled(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /cancel/i.test(msg);
}

// Opens the iOS share sheet. Returns true when the sheet handled it (shared or
// closed), false when the caller should fall back to its own share menu.
export async function nativeShare(opts: { title?: string; text?: string; url: string }): Promise<boolean> {
  if (!isNativeIos()) return false;
  try {
    const { Share } = await import("@capacitor/share");
    await Share.share({ title: opts.title, text: opts.text, url: opts.url, dialogTitle: opts.title });
    return true;
  } catch (err) {
    return shareWasCancelled(err);
  }
}

// A short tap on the phone. "success" after a boost lands, "light" for small taps.
export async function haptic(kind: "success" | "light" = "light"): Promise<void> {
  if (!isNativeIos()) return;
  try {
    const { Haptics, ImpactStyle, NotificationType } = await import("@capacitor/haptics");
    if (kind === "success") await Haptics.notification({ type: NotificationType.Success });
    else await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // Plugin missing in this build: no haptic, nothing else changes.
  }
}

// Native Sign in with Apple (ORD-1178 step 1): Apple's own sheet, from the in-app plugin
// in ios/App/App/SparkzAppleSignIn.swift. Builds before it carry no plugin, so the button
// shows only when the plugin is there.
interface SparkzAppleSignInPlugin {
  authorize(options: { nonce: string }): Promise<{ identityToken: string }>;
}

export function nativeAppleAvailable(): boolean {
  try {
    return isNativeIos() && Capacitor.isPluginAvailable("SparkzAppleSignIn");
  } catch {
    return false;
  }
}

export type NativeAppleResult = { ok: true } | { ok: false; cancelled: boolean; error: string | null };

// Nonce from the server, Apple's sheet, then the token to the server, which sets the
// session cookie. link: add Apple to the signed-in person's account instead.
export async function nativeAppleSignIn(link: boolean): Promise<NativeAppleResult> {
  if (!nativeAppleAvailable()) return { ok: false, cancelled: false, error: "Sign in with Apple is not in this version of the app." };
  const start = await fetch("/api/auth/apple/native", { credentials: "include" }).catch(() => null);
  const startBody = (await start?.json().catch(() => null)) as { ok?: boolean; data?: { nonce?: unknown }; error?: string } | null;
  const nonce = startBody?.ok && typeof startBody.data?.nonce === "string" ? startBody.data.nonce : null;
  if (!nonce) return { ok: false, cancelled: false, error: startBody?.error ?? "Could not start Sign in with Apple." };

  let identityToken: string;
  try {
    const { registerPlugin } = await import("@capacitor/core");
    const plugin = registerPlugin<SparkzAppleSignInPlugin>("SparkzAppleSignIn");
    identityToken = (await plugin.authorize({ nonce })).identityToken;
  } catch (err) {
    if (shareWasCancelled(err)) return { ok: false, cancelled: true, error: null };
    return { ok: false, cancelled: false, error: "Sign in with Apple did not finish. Try again." };
  }

  const res = await fetch("/api/auth/apple/native", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(link ? { identityToken, link: true } : { identityToken }),
  }).catch(() => null);
  const body = (await res?.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
  if (body?.ok) {
    sessionChanged();
    return { ok: true };
  }
  return { ok: false, cancelled: false, error: body?.error ?? "Sign-in failed. Try again." };
}

// Native Google sign-in (ORD-1337): Google's own sheet, from an in-app plugin
// (SparkzGoogleSignIn) that a later iPhone build carries. Google refuses its web sign-in
// inside a WebView, so until the plugin is in the build the button stays hidden. The
// server side is /api/auth/google/native, which is off until SPARKZ_GOOGLE_IOS_CLIENT_ID is set.
interface SparkzGoogleSignInPlugin {
  authorize(options: { nonce: string }): Promise<{ idToken: string }>;
}

export function nativeGoogleAvailable(): boolean {
  try {
    return isNativeIos() && Capacitor.isPluginAvailable("SparkzGoogleSignIn");
  } catch {
    return false;
  }
}

export async function nativeGoogleSignIn(link: boolean): Promise<NativeAppleResult> {
  if (!nativeGoogleAvailable()) return { ok: false, cancelled: false, error: "Google sign-in is not in this version of the app." };
  const start = await fetch("/api/auth/google/native", { credentials: "include" }).catch(() => null);
  const startBody = (await start?.json().catch(() => null)) as { ok?: boolean; data?: { nonce?: unknown }; error?: string } | null;
  const nonce = startBody?.ok && typeof startBody.data?.nonce === "string" ? startBody.data.nonce : null;
  if (!nonce) return { ok: false, cancelled: false, error: startBody?.error ?? "Could not start Google sign-in." };

  let idToken: string;
  try {
    const { registerPlugin } = await import("@capacitor/core");
    const plugin = registerPlugin<SparkzGoogleSignInPlugin>("SparkzGoogleSignIn");
    idToken = (await plugin.authorize({ nonce })).idToken;
  } catch (err) {
    if (shareWasCancelled(err)) return { ok: false, cancelled: true, error: null };
    return { ok: false, cancelled: false, error: "Google sign-in did not finish. Try again." };
  }

  const res = await fetch("/api/auth/google/native", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(link ? { idToken, link: true } : { idToken }),
  }).catch(() => null);
  const body = (await res?.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
  if (body?.ok) {
    sessionChanged();
    return { ok: true };
  }
  return { ok: false, cancelled: false, error: body?.error ?? "Sign-in failed. Try again." };
}
