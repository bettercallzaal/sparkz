"use client";

import { useState } from "react";
import { useAppKit } from "@reown/appkit/react";
import { useAccount, useSignMessage } from "wagmi";
import WalletProviders from "@/app/admin/empire/providers";
import { discordLinkMessage, linkReply } from "@/lib/discord-link";

type Props = { discordId: string; code: string };

export default function DiscordLink(props: Props) {
  return (
    <WalletProviders>
      <Inner {...props} />
    </WalletProviders>
  );
}

function Inner({ discordId, code }: Props) {
  const { address } = useAccount();
  const { open } = useAppKit();
  const { signMessageAsync } = useSignMessage();
  const [reply, setReply] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const sign = async () => {
    if (!address) return open();
    setBusy(true);
    setError(null);
    try {
      const signature = await signMessageAsync({ message: discordLinkMessage(discordId, code) });
      setReply(linkReply(address, signature));
    } catch {
      setError("Your wallet did not confirm. Try again when you are ready.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!reply) return;
    await navigator.clipboard.writeText(reply).catch(() => {});
    setCopied(true);
  };

  return (
    <div className="glass space-y-3 p-4 text-sm">
      <p className="text-muted">
        Confirm one message in the Ethereum wallet that holds your hats. It proves the wallet is yours.
        Nothing is sent and there is no fee.
      </p>
      {!reply ? (
        <button
          type="button"
          onClick={sign}
          disabled={busy}
          className="w-full rounded-lg bg-accent px-4 py-3 font-semibold text-black disabled:opacity-60"
        >
          {busy ? "Check your Ethereum wallet..." : address ? "Confirm to link" : "Connect an Ethereum wallet"}
        </button>
      ) : (
        <>
          <p>Copy this, go back to Discord, press Paste my link code and paste it there.</p>
          <textarea
            readOnly
            value={reply}
            rows={4}
            className="w-full break-all rounded-md border border-border bg-card p-2 font-mono text-xs"
            onFocus={(e) => e.currentTarget.select()}
          />
          <button
            type="button"
            onClick={copy}
            className="w-full rounded-lg bg-accent px-4 py-3 font-semibold text-black"
          >
            {copied ? "Copied" : "Copy link code"}
          </button>
        </>
      )}
      {error && <p className="text-xs text-red-400">{error}</p>}
      {address && <p className="text-xs text-muted">Wallet {address.slice(0, 6)}...{address.slice(-4)}</p>}
    </div>
  );
}
