"use client";

import { useState } from "react";
import { useAppKit } from "@reown/appkit/react";
import { useAccount, useSignMessage } from "wagmi";
import { createSiweMessage } from "viem/siwe";
import WalletProviders from "@/app/admin/empire/providers";
import { CANONICAL_HOST, CANONICAL_URL } from "@/lib/origin";
import { exchangeSiwe, fetchNonce } from "@/lib/auth-session-client";

// Sign in with a wallet: the first way in on the Me page (Zaal, 10 Dec 2026: "Wallet
// login, if u don't have wallet Apple or GitHub", with Farcaster an optional connect).
// Sign-In with Ethereum through /api/auth/siwe, which gives any verified wallet a member
// session; admin powers are re-checked by every admin route, never taken from this.
// The person signs with their own wallet: Sparkz holds no key.
export default function WalletSignIn({ onSignedIn }: { onSignedIn: () => void }) {
  return (
    <WalletProviders>
      <WalletButton onSignedIn={onSignedIn} />
    </WalletProviders>
  );
}

function WalletButton({ onSignedIn }: { onSignedIn: () => void }) {
  const { address, chainId } = useAccount();
  const { open } = useAppKit();
  const { signMessageAsync } = useSignMessage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setError(null);
    if (!address) {
      open();
      return;
    }
    setBusy(true);
    try {
      const issuedAt = new Date();
      const message = createSiweMessage({
        address,
        chainId: chainId ?? 8453,
        domain: CANONICAL_HOST,
        uri: `${CANONICAL_URL}/profile`,
        version: "1",
        nonce: await fetchNonce(),
        issuedAt,
        expirationTime: new Date(issuedAt.getTime() + 5 * 60_000),
        statement: "Sign in to Sparkz.",
      });
      const signature = await signMessageAsync({ message });
      const err = await exchangeSiwe(message, signature);
      if (err) setError(err);
      else onSignedIn();
    } catch {
      setError("Sign-in was cancelled.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={signIn}
        disabled={busy}
        className="btn-spark w-full rounded-lg px-5 py-2.5 text-sm font-semibold disabled:opacity-60 sm:w-auto"
      >
        {busy ? "Check your crypto wallet..." : address ? "Sign in with your crypto wallet" : "Connect a crypto wallet"}
      </button>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}
