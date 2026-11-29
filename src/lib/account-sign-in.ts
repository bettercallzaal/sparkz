import { ALPHA_CLOSED_MESSAGE, isAlphaAllowed } from "@/lib/alpha-access";
import type { AccountView } from "@/lib/accounts";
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
