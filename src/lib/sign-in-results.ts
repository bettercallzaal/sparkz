// The short result codes an Apple, Google or GitHub sign-in lands on the Me page with
// (/profile?signin=<code>, set by /api/auth/oauth/<provider>/callback), and the plain
// sentence each one shows. Pure and browser-safe, so the page and the server share it.

// Set by the OAuth callback on a good sign-in and cleared by the page that lands
// (noteRedirectSignIn, lib/auth-session-client.ts). Holds nothing about the person.
export const SIGNED_IN_COOKIE = "sparkz_signed_in";

export const SIGN_IN_RESULTS = [
  "ok",
  "linked",
  "cancelled",
  "failed",
  "taken",
  "closed",
  "needs-session",
  "busy",
  "unavailable",
] as const;
export type SignInResult = (typeof SIGN_IN_RESULTS)[number];

const MESSAGES: Record<SignInResult, string> = {
  ok: "You are signed in.",
  linked: "Added. You can sign in that way now.",
  cancelled: "Sign-in was cancelled.",
  failed: "Sign-in could not be verified. Try again.",
  taken: "That sign-in already belongs to a different Sparkz account.",
  closed: "Sparkz is in private testing right now. Join the waitlist and we will let you know when it opens.",
  "needs-session": "Sign in first, then add another way to sign in.",
  busy: "Too many sign-in attempts. Wait a few minutes and try again.",
  unavailable: "That way to sign in is not available right now.",
};

// The sentence for a ?signin= value, or null for anything that is not one of ours.
export function signInResultMessage(value: string | null | undefined): string | null {
  return value && (SIGN_IN_RESULTS as readonly string[]).includes(value) ? MESSAGES[value as SignInResult] : null;
}

// Good news is shown plainly; everything else reads as an error.
export function signInResultIsError(value: string | null | undefined): boolean {
  return value !== "ok" && value !== "linked";
}
