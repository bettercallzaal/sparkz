// The line the Me tab shows when the Farcaster sign-in fails (ORD-1569). Before this,
// auth-kit's SignInButton had no onError there, so a failed or timed-out sign-in just
// showed the button again with no reason. Pure, so it is tested without a browser.

export type FarcasterSignInError = { errCode?: string; message?: string } | null | undefined;

export function farcasterSignInErrorText(err: FarcasterSignInError): string {
  const message = err?.message ?? "";
  if (/timed out|timeout/i.test(message)) {
    return "Farcaster sign-in timed out. If you approved it in the Farcaster app, come back here and tap Sign in again.";
  }
  const code = err?.errCode ? ` (${err.errCode})` : "";
  return `Farcaster sign-in did not finish${code}. Try again.`;
}
