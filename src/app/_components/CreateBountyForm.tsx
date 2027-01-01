"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAppKit } from "@reown/appkit/react";
import { parseAbi } from "viem";
import { useAccount, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import WalletProviders from "@/app/admin/empire/providers";
import { useViewer } from "@/lib/view-as";
import { canManageHearth } from "@/lib/can-manage";
import { poidhAbi, POIDH_CHAIN_ID, POIDH_CONTRACT_ADDRESS } from "@/lib/poidh/abi";
import { parseEthToWei, formatEth } from "@/lib/poidh/vote-state";
import { usdForEth } from "@/lib/eth-usd";
import { createBountyFormSchema } from "@/lib/poidh/schemas";
import { albumSlug, ALBUM_MAX, ALBUM_WINDOW_MS } from "@/lib/poidh/album";
import { browserStore, clearPendingTx, isPermanentLinkError, loadPendingTx, savePendingTx } from "@/lib/poidh/pending-tx";

// Owner-only "New bounty" form. The OWNER'S OWN WALLET signs createOpenBounty on Base with
// the reward as the value; Sparkz never holds funds and has no key. poidh refuses contract
// wallets, so connect a normal (EOA) wallet. Once the transaction is sent, the server is
// handed the tx hash, re-reads the receipt on Base and only then saves the link.
// "Check first" simulates the call (an eth_call): nothing is sent and nothing is spent.
const abi = parseAbi(poidhAbi);

export default function CreateBountyForm({
  hearthId,
  ownerFid,
  ownerWallet = null,
}: {
  hearthId: string;
  ownerFid: number | null;
  ownerWallet?: string | null;
}) {
  const viewer = useViewer();
  if (!viewer.ready || !canManageHearth(viewer, ownerFid, ownerWallet)) return null;
  return (
    <WalletProviders>
      <Inner hearthId={hearthId} />
    </WalletProviders>
  );
}

function Inner({ hearthId }: { hearthId: string }) {
  const router = useRouter();
  const { address, chainId } = useAccount();
  const { open } = useAppKit();
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const reader = usePublicClient({ chainId: POIDH_CHAIN_ID });
  // A bounty sent earlier but never linked (the tab was reloaded or closed): read once from
  // the browser. Safe here because this component only mounts in the browser, after the
  // viewer is known (useViewer is never ready during the server render).
  const [pending] = useState(() => loadPendingTx(browserStore(), hearthId));
  const [show, setShow] = useState(pending !== null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [eth, setEth] = useState("0.002");
  // Optional poidh album. Not part of the transaction: poidh keeps albums in its own
  // database and only takes one in the first 5 minutes (see lib/poidh/album.ts).
  const [album, setAlbum] = useState("");
  // Live ETH to USD, display only. null (loading or failed) hides the USD line; the form never waits on it.
  const [ethUsd, setEthUsd] = useState<number | null>(null);
  useEffect(() => {
    if (!show) return;
    let live = true;
    fetch("/api/eth-price")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const usd = j?.data?.usd;
        if (live && typeof usd === "number") setEthUsd(usd);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [show]);
  const usdText = usdForEth(eth, ethUsd);
  const [busy, setBusy] = useState<"check" | "sign" | "save" | "album" | null>(null);
  const [note, setNote] = useState<string | null>(() =>
    pending ? `A bounty you sent (${pending}) is not linked to this Hearth yet. Press Retry linking; it will not send again.` : null,
  );
  const [error, setError] = useState<string | null>(null);
  // Set once the wallet has sent the transaction: a retry then only re-links, it never signs again.
  // It is also kept in the browser, so a reload before linking can still link (see pending-tx.ts).
  const [sentHash, setSentHash] = useState<string | null>(pending);

  function validated() {
    const wei = parseEthToWei(eth);
    if (wei === null) {
      setError("Enter the reward in ETH, like 0.002.");
      return null;
    }
    const parsed = createBountyFormSchema.safeParse({ name, description, reward_wei: wei.toString() });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the form.");
      return null;
    }
    if (album.trim() && !albumSlug.safeParse(album).success) {
      setError("The album is lowercase letters with single hyphens, like wethemmedia. Leave it empty for no album.");
      return null;
    }
    return { ...parsed.data, wei };
  }

  async function ensureWallet(): Promise<boolean> {
    if (!address) {
      open();
      return false;
    }
    if (chainId !== POIDH_CHAIN_ID) await switchChainAsync({ chainId: POIDH_CHAIN_ID });
    return true;
  }

  async function check() {
    setError(null);
    setNote(null);
    const v = validated();
    if (!v) return;
    try {
      if (!(await ensureWallet()) || !address) return;
      setBusy("check");
      await reader!.simulateContract({
        address: POIDH_CONTRACT_ADDRESS,
        abi,
        functionName: "createOpenBounty",
        args: [v.name, v.description],
        value: v.wei,
        account: address,
      });
      setNote(`Looks good: ${formatEth(v.wei)} ETH would post. Nothing was sent.`);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }

  async function link(hash: string) {
    setBusy("save");
    setError(null);
    setNote("Sent. Waiting for it to be confirmed...");
    try {
      await reader!.waitForTransactionReceipt({ hash: hash as `0x${string}` });
      const res = await fetch("/api/hearth-bounties", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hearth_id: hearthId, tx_hash: hash }),
      });
      const json = await res.json().catch(() => ({ ok: false }));
      if (!res.ok || !json.ok) {
        setNote(null);
        if (isPermanentLinkError(res.status, json.error)) {
          // Retrying can never fix this one, so do not leave the owner behind Retry linking.
          clearPendingTx(browserStore(), hearthId);
          setSentHash(null);
          setError(`Sparkz could not link ${hash}: ${json.error}`);
          return;
        }
        setError(`The bounty is posted (${hash}) but Sparkz could not link it: ${json.error ?? "try again"}. Use Retry linking; it will not send again.`);
        return;
      }
      clearPendingTx(browserStore(), hearthId);
      setSentHash(null);
      const wanted = albumSlug.safeParse(album);
      if (album.trim() && wanted.success) {
        const filed = await fileAlbum(hash, wanted.data);
        router.refresh();
        // The bounty is posted and linked either way. Clear the fields so the open form
        // cannot post it a second time, and leave the album result on screen.
        setName("");
        setDescription("");
        setAlbum("");
        if (filed) setNote(`Bounty posted, linked, and filed in the ${wanted.data} album on poidh.`);
        else {
          setNote("Bounty posted and linked to this Hearth.");
          setError(`poidh did not file it in the ${wanted.data} album. poidh only takes an album in the first 5 minutes, so ask poidh to add it.`);
        }
        return;
      }
      setNote("Bounty posted and linked to this Hearth.");
      setShow(false);
      router.refresh();
    } catch {
      setNote(null);
      setError(`The bounty may be on Base (${hash}) but linking failed. Use Retry linking; it will not send again.`);
    } finally {
      setBusy(null);
    }
  }

  // Ask poidh to file the linked bounty in the album. poidh needs a few seconds to index a
  // new bounty, so ask again while it says "indexing", and stop before poidh's own
  // 5 minute limit. True only when poidh confirmed the album.
  async function fileAlbum(hash: string, slug: string): Promise<boolean> {
    setBusy("album");
    setNote(`Posted and linked. Filing it in the ${slug} album on poidh...`);
    const stopAt = Date.now() + ALBUM_WINDOW_MS - 60_000;
    while (Date.now() < stopAt) {
      try {
        const res = await fetch("/api/hearth-bounties/album", {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ hearth_id: hearthId, tx_hash: hash, album: slug }),
        });
        const json = await res.json().catch(() => null);
        const state = json?.data?.state;
        if (state === "set") return true;
        // "indexing", poidh briefly unreachable, or our own throttle: worth another try.
        // Anything else (poidh refused, a 400 or 403 from Sparkz) will not change.
        if (state !== "indexing" && state !== "unavailable" && res.status !== 429) return false;
      } catch {
        // network blip: try again
      }
      await new Promise((r) => setTimeout(r, 3_000));
    }
    return false;
  }

  async function post() {
    if (sentHash) return link(sentHash);
    setError(null);
    setNote(null);
    const v = validated();
    if (!v) return;
    try {
      if (!(await ensureWallet())) return;
      // Ask before the wallet signs: a bounty from a wallet that is not on the owner's
      // Farcaster account cannot be linked, and by then the reward is already paid.
      const res = await fetch(
        `/api/hearth-bounties/wallet-check?hearth_id=${encodeURIComponent(hearthId)}&wallet=${encodeURIComponent(address ?? "")}`,
      );
      const json = (await res.json().catch(() => ({}))) as { data?: { check?: string; error?: string }; error?: string };
      if (json.data?.check !== "yes") {
        setError(json.data?.error ?? json.error ?? "Sparkz could not check this wallet. Nothing was sent. Try again in a minute.");
        return;
      }
      setBusy("sign");
      const hash = await writeContractAsync({
        chainId: POIDH_CHAIN_ID,
        address: POIDH_CONTRACT_ADDRESS,
        abi,
        functionName: "createOpenBounty",
        args: [v.name, v.description],
        value: v.wei,
      });
      savePendingTx(browserStore(), hearthId, hash);
      setSentHash(hash);
      setBusy(null);
      await link(hash);
      return;
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }

  if (!show) {
    return (
      <button type="button" onClick={() => setShow(true)} className="mb-4 rounded-lg border border-border px-3 py-2 text-sm hover:border-accent">
        New bounty
      </button>
    );
  }
  return (
    <div className="glass mb-4 space-y-3 p-4 text-sm">
      <div className="font-medium">New bounty</div>
      <input
        className="w-full rounded-lg border border-border bg-card px-3 py-2"
        placeholder="Name (what you need done)"
        maxLength={100}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <textarea
        className="h-32 w-full rounded-lg border border-border bg-card px-3 py-2"
        placeholder="Describe the work, what counts as done, and the rights you want."
        maxLength={4000}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <label className="block text-xs text-muted">
        Reward in ETH (on Base)
        <input
          className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm"
          inputMode="decimal"
          value={eth}
          onChange={(e) => setEth(e.target.value)}
        />
        {usdText && <span className="mt-1 block text-xs text-muted">{usdText} at the current price. Display only; the reward sent is the ETH amount.</span>}
      </label>
      <label className="block text-xs text-muted">
        poidh album (optional)
        <input
          className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm"
          placeholder="wethemmedia"
          maxLength={ALBUM_MAX}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={album}
          onChange={(e) => setAlbum(e.target.value.toLowerCase())}
        />
        <span className="mt-1 block text-xs text-muted">
          Files the bounty in that album on poidh, or starts a new one. It can only be set now: after 5 minutes only poidh can change it.
        </span>
      </label>
      <p className="text-xs text-muted">
        Your own Ethereum wallet confirms this and pays the reward plus a network fee. Use a regular wallet, not a smart-contract wallet.
        poidh takes 2.5% when a claim is accepted. Sparkz never holds the funds.
      </p>
      {note && <p className="text-xs text-accent">{note}</p>}
      {error && <p className="text-xs text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy !== null} onClick={check} className="rounded-lg border border-border px-3 py-2 disabled:opacity-50">
          {busy === "check" ? "Checking..." : "Check first (sends nothing)"}
        </button>
        <button type="button" disabled={busy !== null} onClick={post} className="rounded-lg bg-accent px-3 py-2 font-medium text-black disabled:opacity-50">
          {busy === "sign" ? "Confirm in wallet..." : busy === "save" ? "Linking..." : busy === "album" ? "Filing in album..." : sentHash ? "Retry linking" : address ? "Post bounty" : "Connect wallet"}
        </button>
        {sentHash && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => {
              // For a transaction that never confirmed (dropped or replaced in the wallet).
              // Forgetting only clears this browser's note; it changes nothing on Base.
              clearPendingTx(browserStore(), hearthId);
              setSentHash(null);
              setNote(null);
              setError(null);
            }}
            className="px-2 text-xs text-muted hover:underline"
          >
            Forget it
          </button>
        )}
        <button type="button" disabled={busy !== null} onClick={() => setShow(false)} className="ml-auto px-2 text-muted">
          Cancel
        </button>
      </div>
    </div>
  );
}

function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/User rejected|denied/i.test(m)) return "You cancelled in your wallet.";
  if (/ContractsCannotCreateBounties/.test(m)) return "poidh refuses smart-contract wallets. Use a regular wallet.";
  if (/MinimumBountyNotMet/.test(m)) return "The reward is below the poidh minimum.";
  if (/insufficient funds/i.test(m)) return "Not enough ETH on Base for the reward plus the network fee.";
  return "That did not go through. Nothing is posted unless your wallet confirms it.";
}
