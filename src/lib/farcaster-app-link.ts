// Opening the Farcaster app from a phone browser to approve a sign-in.
//
// Collin, 22 Dec 2026 (Android, Farcaster installed): signing in from the browser never
// offered the Farcaster app. A plain https link leaves it to each browser whether the app
// opens; Android's intent: link names the app, so it opens when it is installed and falls
// back to the same page on the web when it is not.

const APP_PACKAGE = "com.farcaster.mobile";
const HOSTS = new Set(["farcaster.xyz", "warpcast.com"]);

export function isAndroidBrowser(ua: string): boolean {
  return /android/i.test(ua);
}

/** A phone, where the Farcaster app is on this device and a QR code is no use. */
export function isPhoneBrowser(ua: string): boolean {
  return isAndroidBrowser(ua) || /iPhone|iPod/.test(ua);
}

/** The link that opens the sign-in request in the Farcaster app, or null if it is not one. */
export function farcasterAppHref(url: string | undefined, android: boolean): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !HOSTS.has(u.hostname)) return null;
  if (!android) return u.href;
  return (
    `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=${APP_PACKAGE};` +
    `S.browser_fallback_url=${encodeURIComponent(u.href)};end`
  );
}
