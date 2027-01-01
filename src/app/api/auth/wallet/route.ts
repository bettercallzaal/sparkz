import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { parseSiweMessage } from "viem/siwe";
import { z } from "zod";
import { forbidCrossSite, ok, serverError, tooManyRequests, zodError } from "@/lib/http";
import { memoryLimitHit, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS } from "@/lib/memory-limit";
import { clientIpHash } from "@/lib/rate-limit";
import { accountSessionValue } from "@/lib/account-sign-in";
import { linkedWallets, linkTo, unlinkWallet, type AccountView } from "@/lib/accounts";
import { ADD_WALLET_STATEMENT } from "@/lib/add-wallet";
import { CANONICAL_HOST } from "@/lib/origin";
import { verifySiweLogin } from "@/lib/siwe";
import {
  consumeNonce,
  crossSiteCookie,
  NONCE_COOKIE,
  readNonceCookie,
  sessionClaims,
  setSessionCookie,
  signInChangeClaims,
} from "@/lib/session";

export const dynamic = "force-dynamic";

const addSchema = z.object({
  message: z.string().min(1).max(4000),
  // Same bound as /api/auth/siwe: a smart wallet's signature can run past 2000.
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/).max(8000),
});
const removeSchema = z.object({ address: z.string().regex(/^0x[0-9a-fA-F]{40}$/) });

const refuse = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });
const SIGN_IN_FIRST = "Sign in first to change your wallets.";

// The session is renewed after a change, because it carries the account's first wallet.
function renewed(account: AccountView, wallets: string[]) {
  const session = accountSessionValue(account);
  if (!session.ok) return refuse(session.status, session.error);
  const res = ok({ wallets });
  setSessionCookie(res, session.value);
  return res;
}

// GET /api/auth/wallet - the wallets on the caller's own account. Only ever their own.
export async function GET(req: NextRequest) {
  try {
    const claims = sessionClaims(req);
    return ok({ wallets: claims ? await linkedWallets(claims) : [] });
  } catch (err) {
    return serverError(err, "auth.wallet.GET");
  }
}

// POST /api/auth/wallet - add one more wallet to the signed-in person's account. Body
// { message, signature }: a free signature from that wallet, checked exactly like a wallet
// sign-in (nonce, domain, chain, expiry), so nobody can add a wallet they do not hold.
export async function POST(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;
    if (memoryLimitHit(`auth:${clientIpHash(req)}`, SIGN_IN_LIMIT, SIGN_IN_WINDOW_MS)) {
      return tooManyRequests("Too many tries. Wait a few minutes and try again.");
    }
    const parsed = addSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const claims = signInChangeClaims(req);
    if (!claims) return refuse(401, SIGN_IN_FIRST);

    const denied = () => refuse(401, "We could not check that signature. Try again.");
    const nonce = readNonceCookie(req.cookies.get(NONCE_COOKIE)?.value);
    if (!nonce || parseSiweMessage(parsed.data.message).statement !== ADD_WALLET_STATEMENT) return denied();
    let address: string;
    try {
      address = await verifySiweLogin({
        message: parsed.data.message,
        signature: parsed.data.signature as `0x${string}`,
        nonce,
        domain: CANONICAL_HOST,
      });
    } catch (err) {
      console.warn("[sparkz:auth.wallet] rejected:", (err as Error).message);
      return denied();
    }
    if (!consumeNonce(nonce)) return denied();

    const linked = await linkTo(claims, "wallet", address);
    if (!linked) return refuse(401, SIGN_IN_FIRST);
    if (!linked.ok) return refuse(409, "That wallet is already on a different Sparkz account.");
    const wallets = await linkedWallets({ fid: null, address: null, accountId: linked.account.accountId });
    const res = renewed(linked.account, wallets);
    res.cookies.set(NONCE_COOKIE, "", crossSiteCookie(0));
    return res;
  } catch (err) {
    return serverError(err, "auth.wallet.POST");
  }
}

// DELETE /api/auth/wallet - take a wallet off the caller's own account. Body { address }.
export async function DELETE(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;
    const parsed = removeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const claims = signInChangeClaims(req);
    if (!claims) return refuse(401, SIGN_IN_FIRST);
    const gone = await unlinkWallet(claims, parsed.data.address);
    if (!gone.ok) {
      return gone.reason === "last-way-in"
        ? refuse(409, "This is the only way into your account. Add another one first.")
        : refuse(404, "That wallet is not on your account.");
    }
    return renewed(gone.account, await linkedWallets({ fid: null, address: null, accountId: gone.account.accountId }));
  } catch (err) {
    return serverError(err, "auth.wallet.DELETE");
  }
}
