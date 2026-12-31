"use client";

import { useEffect, useState } from "react";
import { useAccount, useDisconnect, useSignMessage } from "wagmi";
import { useAppKit } from "@reown/appkit/react";
import { createSiweMessage } from "viem/siwe";
import { ADD_WALLET_STATEMENT } from "@/lib/add-wallet";
import { accountWallets, addWallet, fetchNonce, removeWallet } from "@/lib/auth-session-client";
import { CANONICAL_HOST, CANONICAL_URL } from "@/lib/origin";

// The wallets a person added to their own Sparkz account, for the Me page.
export function useAccountWallets(signedIn: boolean) {
  const [wallets, setWallets] = useState<string[]>([]);
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    accountWallets().then((w) => alive && w && setWallets(w));
    return () => {
      alive = false;
    };
  }, [signedIn]);
  return { wallets: signedIn ? wallets : [], setWallets };
}

// Adding one: pick it in the wallet window, then a free signature proves it is yours.
// Must sit inside WalletProviders.
export function useWalletChange(onChanged: (wallets: string[]) => void) {
  const { address, chainId } = useAccount();
  const { open } = useAppKit();
  const { disconnectAsync } = useDisconnect();
  const { signMessageAsync } = useSignMessage();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function settle(result: string[] | string) {
    if (typeof result === "string") setError(result);
    else onChanged(result);
    setBusy(null);
  }

  async function add() {
    if (!address) return void open();
    setError(null);
    setBusy(address);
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
        statement: ADD_WALLET_STATEMENT,
      });
      settle(await addWallet(message, await signMessageAsync({ message })));
    } catch {
      settle("Nothing was added. Press Add again when you are ready to sign.");
    }
  }

  // The one open now is closed first, so the window offers a choice and not that one again.
  async function pickAnother() {
    setError(null);
    await disconnectAsync().catch(() => undefined);
    await open({ view: "Connect" });
  }

  async function remove(which: string) {
    setError(null);
    setBusy(which);
    settle(await removeWallet(which));
  }

  return { add, pickAnother, remove, busy, error };
}
