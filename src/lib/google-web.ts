import { safeReturnPath } from "@/lib/return-path";

// Google sign-in on the website with a public client id only, no client secret. The browser
// goes to Google and comes back to /auth/google with an ID token in the address fragment
// (never sent to a server log). That page posts it to /api/auth/google/native, which checks
// Google's signature, audience, age and the single-use nonce kept in this browser's cookie.
//
// The id is public (Google shows it to every visitor), so it can live here like the Reown
// project id. SPARKZ_GOOGLE_WEB_CLIENT_ID replaces it; set to "off", it hides the button.
//
// SONGCHAINN and Sparkz share one Google app (IMan, 23 Dec 2026), so Google names SONGCHAINN
// on its sign-in page. It lives in the Song Chain Google Cloud project.
const BUILT_IN_CLIENT_ID = "541798318088-t7i3uqpdihatrf3530p58qgqpuvdej4n.apps.googleusercontent.com";

export const GOOGLE_RETURN_PATH = "/auth/google";
export const GOOGLE_ATTEMPT_KEY = "sparkz_google_attempt";

/** Server-side: the web client id, or null when it is not set or not a Google client id. */
export function googleWebClientId(): string | null {
  const id = process.env.SPARKZ_GOOGLE_WEB_CLIENT_ID?.trim() || BUILT_IN_CLIENT_ID;
  return /^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(id) ? id : null;
}

export interface GoogleAttempt {
  state: string;
  link: boolean;
  next: string | null;
}

export function googleAuthorizeUrl(o: { clientId: string; origin: string; nonce: string; state: string }): string {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({
    client_id: o.clientId,
    redirect_uri: `${o.origin}${GOOGLE_RETURN_PATH}`,
    response_type: "id_token",
    scope: "openid",
    nonce: o.nonce,
    state: o.state,
    prompt: "select_account",
  }).toString();
  return u.toString();
}

export type GoogleReturn =
  | { ok: true; idToken: string; link: boolean; next: string }
  | { ok: false; cancelled: boolean; next: string };

/** Read what Google sent back. The state must match the attempt this browser started. */
export function readGoogleReturn(hash: string, saved: string | null): GoogleReturn {
  let attempt: Partial<GoogleAttempt> | null = null;
  try {
    attempt = saved ? (JSON.parse(saved) as Partial<GoogleAttempt> | null) : null;
  } catch {
    attempt = null;
  }
  const next = safeReturnPath(attempt?.next) ?? "/profile";
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (!attempt || typeof attempt.state !== "string" || !attempt.state || params.get("state") !== attempt.state) {
    return { ok: false, cancelled: false, next };
  }
  const idToken = params.get("id_token");
  if (!idToken) return { ok: false, cancelled: params.get("error") === "access_denied", next };
  return { ok: true, idToken, link: attempt.link === true, next };
}
