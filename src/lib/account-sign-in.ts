import { ALPHA_CLOSED_MESSAGE, isAlphaAllowed } from "@/lib/alpha-access";
import type { AccountView } from "@/lib/accounts";
import { linkTo, signInWith, type Provider, type LinkResult } from "@/lib/accounts";
import { mintAccountSession, type SessionClaims } from "@/lib/session";

// The last step of every non-crypto sign-in (Apple, Google, GitHub, email code): the same
// private-alpha rule as the Farcaster and wallet doors (lib/alpha-access.ts), then the
// session cookie value. While the alpha lock is on, an account gets in only when it has
// linked an allowlisted FID or wallet.

export type AccountSessionResult =
  | { ok: true; value: string }
  | { ok: false; status: 403 | 503; error: string };

export const SIGN_IN_NOT_CONFIGURED = "Sign-in not configured (set SPARKZ_SESSION_SECRET)";

export function accountSessionValue(account: AccountView): AccountSessionResult {
  if (!isAlphaAllowed({ fid: account.fid, address: account.address })) {
    return { ok: false, status: 403, error: ALPHA_CLOSED_MESSAGE };
  }
  const value = mintAccountSession(account);
  if (!value) return { ok: false, status: 503, error: SIGN_IN_NOT_CONFIGURED };
  return { ok: true, value };
}

export type CompleteAccountSignIn =
  | { ok: true; linked: boolean; session: string }
  | { ok: false; result: "needs-session" | "taken" | "closed" | "unavailable" };

// Shared last step for OAuth callbacks and native Apple sign-in. Provider identity is
// already verified by the caller; this keeps account linking and session rules identical.
export async function completeAccountSignIn(
  provider: Provider,
  subject: string,
  linkFrom: SessionClaims | null,
): Promise<CompleteAccountSignIn> {
  let account: AccountView;
  if (linkFrom) {
    const linked: LinkResult | null = await linkTo(linkFrom, provider, subject);
    if (!linked) return { ok: false, result: "needs-session" };
    if (!linked.ok) return { ok: false, result: "taken" };
    account = linked.account;
  } else {
    account = await signInWith(provider, subject);
  }
  const session = accountSessionValue(account);
  if (!session.ok) return { ok: false, result: session.status === 403 ? "closed" : "unavailable" };
  return { ok: true, linked: linkFrom !== null, session: session.value };
}

// The session claims a link was started from, as kept in the signed OAuth state cookie.
export function linkClaimsFrom(raw: unknown): SessionClaims | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { fid?: unknown; addr?: unknown; uid?: unknown };
  const fid = typeof r.fid === "number" && Number.isInteger(r.fid) && r.fid > 0 ? r.fid : null;
  const address = typeof r.addr === "string" && /^0x[0-9a-f]{40}$/.test(r.addr) ? r.addr : null;
  const accountId =
    typeof r.uid === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(r.uid)
      ? r.uid
      : null;
  if (fid === null && address === null && accountId === null) return null;
  return { fid, address, accountId };
}
