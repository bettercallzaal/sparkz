"use client";

import { useAccount, useDisconnect } from "wagmi";
import { useAppKit } from "@reown/appkit/react";
import CopyButton from "./CopyButton";
import { openSettingsTab } from "./SettingsTabs";

// "Is my wallet connected?" answered in one look (Zaal, 27 Dec 2026: he could not tell).
// Two different things used to be mixed up, or not shown at all once the page was reopened:
//   - a wallet that belongs to this account (signed in with it, or on the Farcaster account)
//   - a wallet open in this browser right now (wagmi), needed only to sign something
// The card is lit when there is a wallet and cold when there is none, and says which it is.
// Both components must sit inside WalletProviders.
export type KnownWallet = { address: string; from: string };

const short = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// Whether the account's wallets have been read yet. "No wallet" is only said once they have.
export type WalletRead = "reading" | "done" | "failed";

function useWallet(known: KnownWallet[], read: WalletRead) {
  const { address, isConnected, isReconnecting, connector } = useAccount();
  const open = isConnected && address ? address : null;
  const main = open ?? known[0]?.address ?? null;
  const state: "open" | "linked" | "none" = open ? "open" : known.length ? "linked" : "none";
  return { open, main, state, checking: !open && !known.length && (isReconnecting || read === "reading"), unsure: !open && !known.length && read === "failed", app: connector?.name ?? null };
}

export function WalletPill({ known, read }: { known: KnownWallet[]; read: WalletRead }) {
  const w = useWallet(known, read);
  const words = w.checking ? "Checking your wallet" : w.unsure ? "Could not check your wallet" : w.state === "open" ? "Wallet connected" : w.state === "linked" ? "Wallet linked" : "No wallet connected";
  return (
    <button type="button" onClick={() => openSettingsTab("wallet")} className="set-pill" data-on={w.state !== "none"}>
      <span className={w.state === "none" ? "set-dot-off" : "spark-dot"} aria-hidden />
      {words}
      {w.main && <span className="font-mono text-[13px] opacity-80">{short(w.main)}</span>}
    </button>
  );
}

export default function WalletPanel({ known, read }: { known: KnownWallet[]; read: WalletRead }) {
  const w = useWallet(known, read);
  const { open } = useAppKit();
  const { disconnect } = useDisconnect();
  const mine = w.open ? known.find((k) => same(k.address, w.open!)) : undefined;

  const title = w.checking ? "Checking..." : w.unsure ? "Could not check" : w.state === "open" ? "Connected" : w.state === "linked" ? "Linked to you" : "No wallet connected";
  const line =
    w.state === "open"
      ? mine
        ? "This wallet is on your account and open in this browser."
        : known.length
          ? "This wallet is open in this browser, but it is not one of the wallets on your account."
          : "This wallet is open in this browser. It is not on your account yet."
      : w.state === "linked"
        ? "This wallet is on your account. It is not open in this browser, which only matters when you need to sign something."
        : w.checking
          ? "Looking for the wallets on your account."
          : w.unsure
            ? "Farcaster did not answer, so we cannot see your wallets right now. Refresh to try again."
            : "You can still browse and boost without one.";

  return (
    <section>
      <h2>Wallet</h2>
      <div className="wallet-top">
      <div className="wallet-card" data-state={w.state} role="status">
        <span className="wallet-sheen" aria-hidden />
        <div className="flex items-center gap-3">
          <span className="wallet-light" aria-hidden />
          <b>{title}</b>
          {w.state === "open" && w.app && <span className="ml-auto truncate text-sm font-medium">{w.app}</span>}
        </div>
        <div className="wallet-number">{w.main ? short(w.main) : "0x..."}</div>
      </div>
      <div>
      <p className="set-lead">{line}</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {w.state === "open" ? (
          <>
            <button type="button" onClick={() => open()} className="set-btn">Change wallet</button>
            <button type="button" onClick={() => disconnect()} className="set-btn">Disconnect</button>
          </>
        ) : (
          <button type="button" onClick={() => open()} className={w.state === "none" ? "btn-spark set-main" : "set-btn"}>
            {w.state === "none" ? "Connect a wallet" : "Open it in this browser"}
          </button>
        )}
      </div>
      </div>
      </div>

      {known.length > 0 && (
        <>
          <h3>{known.length === 1 ? "On your account" : `${known.length} wallets on your account`}</h3>
          <ul className="set-list">
            {known.map((k) => (
              <li key={k.address}>
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-base">{short(k.address)}</span>
                  <span className="block text-[15px] text-muted">{k.from}</span>
                </span>
                {w.open && same(w.open, k.address) && <span className="set-tag">Open now</span>}
                <CopyButton value={k.address} label="Address copied" />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
