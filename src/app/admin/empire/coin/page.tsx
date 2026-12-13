"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { base } from "viem/chains";
import { useAppKit } from "@reown/appkit/react";
import { useAccount, useChainId, usePublicClient, useSwitchChain, useWalletClient } from "wagmi";
import { Clanker, SEND_UNCERTAIN } from "clanker-sdk/v5";
import type { Hearth } from "@/lib/supabase/types";
import AdminSignIn from "@/app/_components/AdminSignIn";
import {
  BASE_CHAIN_ID,
  EMPIRE_FEE_WALLET,
  FALLBACK_PROTOCOL_FEE,
  summarizeTokenConfig,
  tokenFromReceipt,
  type LaunchExtras,
  type LaunchSummary,
  type ProtocolFee,
  type TradeSplit,
} from "@/lib/empire/launch-summary";
import { checkGas, gasBlocksSign, type GasCheck } from "@/lib/gas-precheck";

// Graduation: launch a Hearth's coin through Empire Builder (Clanker V5 on Base).
// Clanker v4 no longer takes new launches. A V5 coin charges a tax on every buy and sell
// instead of LP fees; Clanker keeps its cut and the rest splits between Empire (a fixed
// 20%), any burn or holder share, and the creator side (optionally split with other wallets).
// 1. Preview (the dry run): /api/empire/token-config builds the Clanker config (API key
//    stays server-side). The page shows every share of the tax, the dev buy and the exact
//    contract call, and simulates it on Base. Nothing is signed or sent.
// 2. Sign: the owner's wallet deploys THAT config with clanker-sdk/v5 (wallet pays gas).
//    The tx hash is saved on the Hearth (/api/empire/token-pending) before waiting.
// 3. /api/empire/register-token: Empire checks the deploy tx and creates the empire.
// A retry after step 2 finishes the same coin; it never deploys a second one.
// ?dryrun=1 shows the preview with no sign button at all.

type Step = "idle" | "config" | "deploy" | "confirm" | "register";

const STEP_TEXT: Record<Step, string> = {
  idle: "",
  config: "Getting the launch settings from Empire...",
  deploy: "Confirm the deploy in your wallet...",
  confirm: "Waiting for Base to confirm the coin...",
  register: "Creating the empire treasury...",
};

type DeployInput = Parameters<Clanker["deploy"]>[0];
type DeployOptions = { devBuySlippagePercent?: number; deadlineSeconds?: number };

// Empire's JSON carries the holder minimum as a base-unit string; the SDK wants a bigint.
function toDeployInput(config: unknown): DeployInput {
  const c = { ...(config as Record<string, unknown>) };
  const div = c.dividends as { share?: unknown; minimumHolding?: unknown } | undefined;
  if (div) c.dividends = { ...div, minimumHolding: BigInt(String(div.minimumHolding)) };
  return c as unknown as DeployInput;
}

// Only the deploy options this page understands, from Empire's deployOptions.
function toDeployOptions(o: Record<string, unknown> | null): DeployOptions {
  const out: DeployOptions = {};
  if (o && typeof o.devBuySlippagePercent === "number") out.devBuySlippagePercent = o.devBuySlippagePercent;
  if (o && typeof o.deadlineSeconds === "number") out.deadlineSeconds = o.deadlineSeconds;
  return out;
}

// Clanker's cut as the V5 factory states it now (rates are in 1e6 = 1%).
async function readProtocolFee(clanker: Clanker): Promise<ProtocolFee> {
  try {
    const p = (await clanker.taxPolicy()).protocolFeeConfiguration;
    return {
      taxSharePct: p.protocolTaxShare / 1e6,
      minTradePct: p.minimumProtocolFeeRate / 1e6,
      maxTradePct: p.maximumProtocolFeeRate / 1e6,
      live: true,
    };
  } catch {
    return FALLBACK_PROTOCOL_FEE;
  }
}

interface Preview {
  tokenConfig: unknown;
  deployOptions: DeployOptions;
  summary: LaunchSummary;
  protocolFee: ProtocolFee;
  factory: string;
  functionName: string;
  valueWei: string;
  simulated: string | null; // null = the simulation passed
  readAt: string; // when Empire's config was read for this review (ISO)
}

interface PendingLaunch {
  tx: string;
  name: string;
  symbol: string;
  logo: string;
}

const pendingKey = (hearthId: string) => `sparkz.pendingLaunch.${hearthId}`;
// V5 tax is 1% to 10%, in steps of 0.01; shares are whole percents here.
const clampTax = (n: number) => (Number.isFinite(n) ? Math.max(1, Math.min(10, Math.round(n * 100) / 100)) : 1);
const clampShare = (n: number, max: number) => (Number.isFinite(n) ? Math.max(0, Math.min(max, Math.round(n))) : 0);
const short = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}...${a.slice(-4)}` : a);

export default function EmpireCoinPage() {
  const [hearths, setHearths] = useState<Hearth[]>([]);
  const [hearthId, setHearthId] = useState("");
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [logoUri, setLogoUri] = useState("");
  const [bio, setBio] = useState("");
  const [buyFee, setBuyFee] = useState(2);
  const [sellFee, setSellFee] = useState(2);
  const [holderPct, setHolderPct] = useState(0);
  const [burnPct, setBurnPct] = useState(0);
  const [slotWallet, setSlotWallet] = useState("");
  const [slotPct, setSlotPct] = useState(0);
  const [devBuyEth, setDevBuyEth] = useState("");
  const [devBuyTo, setDevBuyTo] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [farcaster, setFarcaster] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [step, setStep] = useState<Step>("idle");
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [result, setResult] = useState<{ token: string; treasury: string | null; tx: string } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [sent, setSent] = useState<PendingLaunch | null>(null); // sent in this tab
  const [tick, setTick] = useState(0); // bumps when the saved launch changes
  const [dryRun, setDryRun] = useState(false);

  const { address } = useAccount();
  const chainId = useChainId();
  const { switchChainAsync } = useSwitchChain();
  const { data: walletClient } = useWalletClient();
  const publicClient = usePublicClient({ chainId: base.id });
  const { open } = useAppKit();
  const owner = address ?? "";

  // Hearths: the admin list first (includes Hearths the public list hides, like a
  // tokenless one under review), the public list if this session is not an admin.
  // A launch link can pre-fill the form: ?hearth=<slug>&symbol=&buy=&sell=&holders=&logo=
  const loadHearths = () => {
    const q = new URLSearchParams(window.location.search);
    const want = q.get("hearth");
    fetch("/api/capsules?review=all")
      .then((r) => (r.ok ? r.json() : fetch("/api/capsules").then((p2) => p2.json())))
      .then((j) => {
        setDryRun(q.get("dryrun") === "1");
        if (!j.ok) return;
        const list = j.data as Hearth[];
        setHearths(list);
        const h = want ? list.find((x) => x.slug === want) : list[0];
        if (want && !h) {
          // Never fall back to another Hearth: a coin on the wrong one cannot be undone.
          setHearthId("");
          setNeedsAuth(true);
          setErr(`Hearth "${want}" is not in the list. Sign in as admin to load it.`);
          return;
        }
        setErr(null);
        setHearthId(h?.id ?? "");
        setName(q.get("name") ?? h?.name ?? "");
        // The rest of the launch link, applied once the Hearth is known.
        const sym = q.get("symbol");
        if (sym) setSymbol(sym.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12));
        const tax = (k: string, set: (n: number) => void) => {
          const n = Number(q.get(k));
          if (q.has(k) && Number.isFinite(n)) set(clampTax(n));
        };
        tax("buy", setBuyFee);
        tax("sell", setSellFee);
        const h2 = Number(q.get("holders"));
        if (q.has("holders") && Number.isFinite(h2)) setHolderPct(Math.max(0, Math.min(80, Math.round(h2))));
        const logo = q.get("logo");
        if (logo && logo.startsWith("https://")) setLogoUri(logo);
      });
  };

  useEffect(() => {
    loadHearths();
  }, []);

  // A launch already sent for this Hearth (saved on the Hearth, or in this browser):
  // the page offers to finish it and never to launch again.
  const pending = useMemo<PendingLaunch | null>(() => {
    void tick;
    const h = hearths.find((x) => x.id === hearthId);
    const econ = (h?.economic_config ?? {}) as { pending_deploy_tx?: unknown; token_address?: unknown };
    if (!hearthId || econ.token_address) return null;
    let local: PendingLaunch | null = null;
    try {
      local = typeof window === "undefined" ? null : (JSON.parse(localStorage.getItem(pendingKey(hearthId)) ?? "null") as PendingLaunch | null);
    } catch {
      local = null;
    }
    local = local ?? sent;
    const serverTx = typeof econ.pending_deploy_tx === "string" ? econ.pending_deploy_tx : null;
    const tx = serverTx ?? local?.tx ?? null;
    return tx ? { tx, name: local?.name ?? h?.name ?? "", symbol: local?.symbol ?? "", logo: local?.logo ?? "" } : null;
  }, [hearthId, hearths, sent, tick]);

  const uploadLogo = async (file: File) => {
    setUploading(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (r.status === 401 || r.status === 503) {
        setNeedsAuth(true);
        return;
      }
      if (!j.ok) {
        setErr(j.error);
        return;
      }
      setLogoUri(j.data.url);
      setPreview(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const post = async (path: string, body: unknown) => {
    const r = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    if (r.status === 401 || r.status === 503) {
      setNeedsAuth(true);
      throw new Error("Sign in as the Hearth owner first");
    }
    if (!j.ok) throw new Error(j.error ?? "Request failed");
    return j.data;
  };

  const socials = () => ({
    website_url: website.trim() || undefined,
    twitter_url: twitter.trim() || undefined,
    farcaster_url: farcaster.trim() || undefined,
  });

  // What the launcher asked for beyond Empire's defaults, as the server will check it.
  const extrasAsked = (): LaunchExtras => {
    const eth = Number(devBuyEth);
    return {
      slots: slotWallet.trim() && slotPct > 0 ? [{ recipient: slotWallet.trim(), bps: Math.round(slotPct * 100) }] : undefined,
      devBuyEth: eth > 0 ? eth : undefined,
      devBuyRecipient: eth > 0 && devBuyTo.trim() ? devBuyTo.trim() : undefined,
    };
  };

  // The dry run: everything the wallet would be asked to sign, and nothing sent.
  const runPreview = async () => {
    setErr(null);
    setPreview(null);
    setUnderstood(false);
    try {
      if (!walletClient || !publicClient || !owner) throw new Error("Connect a wallet first");
      setStep("config");
      const asked = extrasAsked();
      const { tokenConfig, deployOptions } = await post("/api/empire/token-config", {
        hearth_id: hearthId,
        name: name.trim(),
        symbol: symbol.trim(),
        image_url: logoUri,
        creator: owner,
        buy_fee: buyFee,
        sell_fee: sellFee,
        dividend_percent: holderPct || undefined,
        burn_percent: burnPct || undefined,
        reward_slots: asked.slots,
        dev_buy_eth: asked.devBuyEth,
        dev_buy_recipient: asked.devBuyRecipient,
        description: bio.trim() || undefined,
        ...socials(),
      });
      const clanker = new Clanker({ wallet: walletClient, publicClient, chainId: base.id });
      const protocolFee = await readProtocolFee(clanker);
      const summary = summarizeTokenConfig(tokenConfig, { creator: owner, extras: asked, protocolFee });
      const opts = toDeployOptions(deployOptions);
      const input = toDeployInput(tokenConfig);
      const tx = await clanker.getDeployTransaction(input, { ...opts, account: owner as `0x${string}` });
      const sim = await clanker.deploySimulate(input, { ...opts, account: owner as `0x${string}` });
      setPreview({
        tokenConfig,
        deployOptions: opts,
        summary,
        protocolFee,
        factory: tx.address,
        functionName: String(tx.functionName),
        valueWei: (tx.value ?? BigInt(0)).toString(),
        simulated: sim.error ? sim.error.message : null,
        readAt: new Date().toISOString(),
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Preview failed");
    } finally {
      setStep("idle");
    }
  };

  const register = async (tx: string, token: string, p: { name: string; symbol: string; logo: string }) => {
    setStep("register");
    const data = await post("/api/empire/register-token", {
      hearth_id: hearthId,
      base_token: token,
      tx_hash: tx,
      owner,
      name: p.name,
      symbol: p.symbol,
      logo_uri: p.logo || undefined,
      bio: bio.trim() || undefined,
      ...socials(),
    });
    localStorage.removeItem(pendingKey(hearthId));
    setSent(null);
    setTick((t) => t + 1);
    setHearths((list) =>
      list.map((h) => (h.id === hearthId ? { ...h, economic_config: { ...h.economic_config, token_address: token } } : h)),
    );
    setResult({ token, treasury: data.empire_address ?? null, tx });
  };

  // Gas pre-check (read only): the connected wallet's Base ETH against the launch's value plus
  // gas. Runs when a preview exists and the wallet is known; a measured shortfall disables Sign.
  const [gas, setGas] = useState<GasCheck | null>(null);
  const readGas = async (): Promise<GasCheck | null> => {
    if (!preview || !publicClient || !address) return null;
    let balanceWei: bigint | null = null;
    let maxFeePerGasWei: bigint | null = null;
    try {
      balanceWei = await publicClient.getBalance({ address });
      const fees = await publicClient.estimateFeesPerGas();
      maxFeePerGasWei = fees.maxFeePerGas ?? (await publicClient.getGasPrice());
    } catch {
      // Leave null: checkGas reports "unknown", which never blocks Sign.
    }
    return checkGas({ balanceWei, maxFeePerGasWei, valueWei: BigInt(preview.valueWei) });
  };
  useEffect(() => {
    let live = true;
    if (!preview || !address) return;
    readGas().then((g) => {
      if (live) setGas(g);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, address, publicClient]);

  // Signs exactly the config shown in the preview. No second fetch, so no second coin.
  // A second click before React re-renders the disabled button would open a second
  // wallet prompt (ORD-713, M4); the ref blocks it within the same frame.
  const signing = useRef(false);
  const sign = async () => {
    if (signing.current) return;
    setErr(null);
    if (!preview || preview.summary.problems.length > 0 || preview.simulated || dryRun || pending) return;
    signing.current = true;
    try {
      if (!walletClient || !publicClient) throw new Error("Connect a wallet first");
      if (chainId !== base.id) await switchChainAsync({ chainId: base.id });

      // Read the balance again right before the wallet prompt; stop here if it is short.
      const fresh = await readGas();
      setGas(fresh);
      if (fresh && gasBlocksSign(fresh)) throw new Error(fresh.message);

      setStep("deploy");
      const clanker = new Clanker({ wallet: walletClient, publicClient, chainId: base.id });
      const sent = await clanker.deploy(toDeployInput(preview.tokenConfig), preview.deployOptions);
      if (sent.error) {
        // The wallet or RPC failed after the checks passed: the launch may be on the network.
        if (sent.error.data?.rawName === SEND_UNCERTAIN) {
          throw new Error(
            "The launch may have been sent even though the wallet reported an error. Do not launch again: check the wallet's recent transactions first, and send the tx hash to the operator if there is one.",
          );
        }
        throw sent.error;
      }

      // Saved before anything else can fail, so a retry finishes this coin.
      const p = { tx: sent.txHash, name: name.trim(), symbol: symbol.trim(), logo: logoUri };
      localStorage.setItem(pendingKey(hearthId), JSON.stringify(p));
      setSent(p);
      // The Hearth must record this tx before we wait (round 2 bug fix). If that save fails,
      // stop here: the coin may still land, and Finish launch picks it up from this tab's
      // saved tx instead of a retry making a second coin.
      try {
        await post("/api/empire/token-pending", { hearth_id: hearthId, tx_hash: sent.txHash });
      } catch {
        throw new Error(
          `Your launch was sent (${sent.txHash.slice(0, 10)}...) but Sparkz could not record it. Do not launch again. Keep this tab open and press Finish launch in a minute.`,
        );
      }

      setStep("confirm");
      const mined = await sent.waitForTransaction();
      if (mined.error) throw mined.error;
      // The coin exists. A dev buy to another wallet is a second transaction; if that one
      // failed, the bought coins are still in the launching wallet. Say so, and register anyway.
      if (sent.transferError) {
        setNote(
          `The coin launched, but moving the dev buy to ${short(preview.summary.devBuy?.recipient ?? "")} failed. The bought coins are in your wallet: send them on by hand.`,
        );
      }
      setPreview(null);
      await register(sent.txHash, mined.address, p);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Launch failed");
    } finally {
      signing.current = false;
      setStep("idle");
    }
  };

  // Resume a launch whose deploy tx was already sent.
  const finish = async () => {
    if (!pending || !publicClient) return;
    setErr(null);
    try {
      setStep("confirm");
      const receipt = await publicClient.waitForTransactionReceipt({ hash: pending.tx as `0x${string}` });
      if (receipt.status !== "success") {
        throw new Error("That deploy failed on Base, so no coin exists. Ask the operator to clear it.");
      }
      const token = tokenFromReceipt(receipt.logs);
      if (!token) throw new Error("Could not find the coin in that transaction");
      await register(pending.tx, token, {
        name: pending.name || name.trim(),
        symbol: pending.symbol || symbol.trim(),
        logo: pending.logo || logoUri,
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Finishing the launch failed");
    } finally {
      setStep("idle");
    }
  };

  const busy = step !== "idle";
  const isAddr = (a: string) => /^0x[0-9a-fA-F]{40}$/.test(a);
  const slotOk = !slotWallet && !slotPct ? true : isAddr(slotWallet) && slotPct > 0 && slotWallet.toLowerCase() !== owner.toLowerCase();
  const devBuyOk = devBuyEth === "" || Number(devBuyEth) === 0 || (Number(devBuyEth) > 0 && Number(devBuyEth) <= 10 && (!devBuyTo || isAddr(devBuyTo)));
  const ready =
    owner && name.trim() && /^[A-Za-z0-9]{1,12}$/.test(symbol.trim()) && logoUri && hearthId && slotOk && devBuyOk;
  const canSign = Boolean(
    ready && understood && preview && !preview.simulated && preview.summary.problems.length === 0 && !dryRun && !pending && !gasBlocksSign(gas),
  );
  const input = "w-full rounded-md border border-border bg-card px-3 py-2.5 text-sm";
  const label = "mb-1 block text-xs uppercase tracking-wide text-muted";
  // Any edit after a preview throws the preview away, so what is signed is what was read.
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPreview(null);
  };

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/admin/empire" className="text-sm text-muted hover:text-foreground">
          &larr; Tokenless empire
        </Link>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-green-500" /> Base mainnet
        </span>
      </div>

      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Graduate: launch a coin</h1>
        <p className="mt-1 text-sm text-muted">
          Optional. The Hearth works without a coin and nobody has to buy anything to join.
          Only when the backing is real: this launches a Clanker coin on Base through Empire
          Builder and gives it an empire treasury. Your wallet signs and pays the gas.
        </p>
        {dryRun && (
          <p className="mt-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-200">
            Dry run. This page shows everything a launch would sign and sends nothing.
          </p>
        )}
      </header>

      {err && (
        <div className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          {err}
        </div>
      )}

      {note && (
        <div className="mb-4 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
          {note}
        </div>
      )}

      {needsAuth && (
        <section className="mb-6">
          <AdminSignIn
            onSignedIn={() => {
              setNeedsAuth(false);
              loadHearths();
            }}
          />
        </section>
      )}

      {pending && !result && (
        <section className="mb-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <p className="mb-1 font-semibold">A launch was already sent for this Hearth</p>
          <p className="mb-3 text-muted">Finish it here. A new launch is blocked so a second coin is never made.</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={finish} disabled={busy || !owner} className="btn-spark rounded-md px-3 py-1.5 disabled:opacity-40">
              {busy ? STEP_TEXT[step] : "Finish launch"}
            </button>
            <a
              href={`https://basescan.org/tx/${pending.tx}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-border px-3 py-1.5 hover:border-accent"
            >
              Deploy tx
            </a>
          </div>
        </section>
      )}

      {result ? (
        <div className="rounded-xl border border-accent/40 bg-accent/10 p-5 text-sm">
          <p className="mb-3 font-semibold">Coin launched</p>
          <p className="text-muted">Coin (Base)</p>
          <p className="mb-3 break-all font-mono">{result.token}</p>
          <p className="text-muted">Empire treasury</p>
          <p className="mb-4 break-all font-mono">{result.treasury ?? "resolving..."}</p>
          <div className="flex flex-wrap gap-2">
            <a href={`https://www.empirebuilder.world/empire/${result.token}`} target="_blank" rel="noreferrer" className="rounded-md bg-accent px-3 py-1.5 font-medium text-white">
              View on Empire
            </a>
            <a href={`https://basescan.org/tx/${result.tx}`} target="_blank" rel="noreferrer" className="rounded-md border border-border px-3 py-1.5 hover:border-accent">
              Deploy tx
            </a>
            <Link href={`/c/${hearths.find((h) => h.id === hearthId)?.slug ?? ""}`} className="rounded-md border border-border px-3 py-1.5 hover:border-accent">
              View Hearth
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <label className={label}>Hearth</label>
            <select
              value={hearthId}
              onChange={(e) => {
                setHearthId(e.target.value);
                setPreview(null);
                setName(hearths.find((h) => h.id === e.target.value)?.name ?? "");
              }}
              className={input}
            >
              {hearths.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({h.type})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className={label}>Coin name</label>
              <input value={name} onChange={(e) => edit(setName)(e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>Symbol</label>
              <input
                value={symbol}
                onChange={(e) => edit(setSymbol)(e.target.value.toUpperCase())}
                placeholder="IMAN"
                maxLength={12}
                className={input}
              />
            </div>
          </div>

          <div>
            <label className={label}>Image (required)</label>
            {logoUri && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUri} alt="Coin image" className="mb-2 h-16 w-16 rounded-full border border-border object-cover" />
            )}
            <label className="block cursor-pointer rounded-md border border-border bg-card px-3 py-2.5 text-center text-sm hover:border-accent">
              {uploading ? "Uploading..." : logoUri ? "Replace image" : "Upload image"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadLogo(f);
                }}
              />
            </label>
          </div>

          <div>
            <label className={label}>Description</label>
            <textarea value={bio} onChange={(e) => edit(setBio)(e.target.value)} rows={2} className={input} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Tax on buys %</label>
              <input
                type="number"
                min={1}
                max={10}
                step={0.5}
                value={buyFee}
                onChange={(e) => edit(setBuyFee)(clampTax(Number(e.target.value)))}
                className={input}
              />
            </div>
            <div>
              <label className={label}>Tax on sells %</label>
              <input
                type="number"
                min={1}
                max={10}
                step={0.5}
                value={sellFee}
                onChange={(e) => edit(setSellFee)(clampTax(Number(e.target.value)))}
                className={input}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Holders share %</label>
              <input
                type="number"
                min={0}
                max={80}
                value={holderPct}
                onChange={(e) => edit(setHolderPct)(clampShare(Number(e.target.value), 80 - burnPct))}
                className={input}
              />
            </div>
            <div>
              <label className={label}>Burn share %</label>
              <input
                type="number"
                min={0}
                max={80}
                value={burnPct}
                onChange={(e) => edit(setBurnPct)(clampShare(Number(e.target.value), 80 - holderPct))}
                className={input}
              />
            </div>
          </div>
          <p className="-mt-2 text-xs text-muted">
            Every buy and sell pays the tax. Clanker keeps its cut first. Of the rest, Empire
            Builder takes a fixed 20%, holders and burn take the shares set here, and the creator
            side gets the remainder. Holders need at least 10,000 coins to earn their share.
          </p>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className={label}>Extra reward wallet (optional)</label>
              <input
                value={slotWallet}
                onChange={(e) => edit(setSlotWallet)(e.target.value.trim())}
                placeholder="0x..."
                className={`${input} font-mono`}
              />
            </div>
            <div>
              <label className={label}>Its % of creator side</label>
              <input
                type="number"
                min={0}
                max={99}
                value={slotPct}
                onChange={(e) => edit(setSlotPct)(clampShare(Number(e.target.value), 99))}
                className={input}
              />
            </div>
          </div>
          <p className="-mt-2 text-xs text-muted">
            Splits the creator side with one more wallet, for example a community pool. That
            wallet controls its own slot. You keep the rest.
          </p>
          {!slotOk && (
            <p className="-mt-2 text-xs text-red-300">
              The extra reward wallet needs a full 0x address that is not yours, and a share above 0.
            </p>
          )}
          {!devBuyOk && (
            <p className="-mt-2 text-xs text-red-300">
              A dev buy is up to 10 ETH, and the wallet it goes to needs a full 0x address.
            </p>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={label}>Dev buy (ETH)</label>
              <input
                type="number"
                min={0}
                step={0.001}
                value={devBuyEth}
                onChange={(e) => edit(setDevBuyEth)(e.target.value)}
                placeholder="0"
                className={input}
              />
            </div>
            <div className="col-span-2">
              <label className={label}>Bought coins go to</label>
              <input
                value={devBuyTo}
                onChange={(e) => edit(setDevBuyTo)(e.target.value.trim())}
                placeholder="Your wallet"
                disabled={!(Number(devBuyEth) > 0)}
                className={`${input} font-mono disabled:opacity-40`}
              />
            </div>
          </div>
          <p className="-mt-2 text-xs text-muted">
            Optional. Your wallet pays this ETH at launch to buy the first coins, then sends them
            to the wallet named here. Leave it empty for no dev buy.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input value={website} onChange={(e) => edit(setWebsite)(e.target.value)} placeholder="Website URL" className={input} />
            <input value={twitter} onChange={(e) => edit(setTwitter)(e.target.value)} placeholder="X URL" className={input} />
            <input value={farcaster} onChange={(e) => edit(setFarcaster)(e.target.value)} placeholder="Farcaster URL" className={input} />
          </div>

          {owner ? (
            <div className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2.5 text-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
              <span className="font-mono">{short(owner)}</span>
              <button onClick={() => open()} className="ml-auto text-xs text-muted hover:text-foreground">
                change
              </button>
            </div>
          ) : (
            <button onClick={() => open()} className={`${input} hover:border-accent`}>
              Connect wallet
            </button>
          )}

          <button
            onClick={runPreview}
            disabled={busy || !ready || Boolean(pending)}
            className="w-full rounded-lg border border-border bg-card px-3 py-3 text-sm hover:border-accent disabled:opacity-40"
          >
            {busy && step === "config" ? STEP_TEXT[step] : preview ? "Preview again" : "Preview launch (sends nothing)"}
          </button>

          {preview && <LaunchReview p={preview} owner={owner} />}

          {preview && !dryRun && (
            <>
              <label className="flex items-start gap-2 text-xs text-muted">
                <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-0.5" />
                I checked every line above. This puts a real coin on Base mainnet and cannot be undone. No price or returns are promised to anyone.
              </label>
              <p className="text-xs text-muted">
                Use a plain wallet, not a smart wallet or a Safe. Sparkz can only record a launch sent from the connected wallet itself.
              </p>
              {gas && gas.state !== "ok" && (
                <p className={`text-xs ${gas.state === "short" ? "text-red-400" : "text-muted"}`}>{gas.message}</p>
              )}
              <button
                onClick={sign}
                disabled={busy || !canSign}
                className="btn-spark w-full rounded-lg px-3 py-3 text-sm disabled:opacity-40"
              >
                {busy && step !== "config" ? STEP_TEXT[step] : "Sign and launch"}
              </button>
            </>
          )}
          <p className="text-center text-xs text-muted">2 launches per wallet per day (Empire limit).</p>
        </div>
      )}
    </main>
  );
}

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border/50 py-1.5 last:border-0">
      <span className="text-muted">{k}</span>
      <span className={`text-right ${mono ? "break-all font-mono text-xs" : ""}`}>{v}</span>
    </div>
  );
}

// Everything the wallet is about to sign, read from the config itself.
function LaunchReview({ p, owner }: { p: Preview; owner: string }) {
  const s = p.summary;
  const me = owner.toLowerCase();
  const who = (addr: string) =>
    addr.toLowerCase() === me ? "You" : addr.toLowerCase() === EMPIRE_FEE_WALLET.toLowerCase() ? "Empire Builder" : short(addr);
  const fee = p.protocolFee;
  const creatorSlot = s.slots.find((x) => x.recipient.toLowerCase() === me);
  const creatorKeeps = creatorSlot ? creatorSlot.bps / 100 : 100;
  return (
    <section className="rounded-xl border border-border bg-card p-4 text-sm">
      <p className="mb-2 font-semibold">What you will sign</p>
      <Row k="Chain" v={`Base mainnet (${BASE_CHAIN_ID})`} />
      <Row k="Contract" v={`Clanker V5 factory ${p.factory}`} mono />
      <Row k="Call" v={p.functionName} mono />
      <Row
        k="ETH sent with it"
        v={p.valueWei === "0" ? "0, gas only" : `${Number(BigInt(p.valueWei)) / 1e18} ETH (the dev buy)`}
      />
      <Row k="Name and symbol" v={`${s.name} (${s.symbol})`} />
      <Row k="Supply" v="Fixed, minted once, all of it into the Uniswap v4 pool" />
      <Row k="Coin admin" v={short(s.tokenAdmin)} mono />
      <Row k="Tax on buys" v={`${s.buyFee}%`} />
      <Row k="Tax on sells" v={`${s.sellFee}%`} />
      <Row k="Launch protection" v={s.antiSnipe ? "On: a high fee for the first seconds, then the tax above" : "Off"} />
      <Row
        k="Dev buy"
        v={s.devBuy ? `${s.devBuy.ethAmount} ETH, coins sent to ${who(s.devBuy.recipient)}` : "None"}
      />

      <p className="mb-1 mt-4 font-semibold">Who gets the tax</p>
      <Row k="Clanker protocol" v={`${fee.taxSharePct}% of the tax, kept between ${fee.minTradePct}% and ${fee.maxTradePct}% of a trade`} />
      <Row k={`Empire Builder ${short(s.integrator || "?")}`} v={`${s.integratorShare}% of the rest`} />
      {s.holderShare > 0 && (
        <Row k="Holders" v={`${s.holderShare}% of the rest, for wallets holding ${s.holderMinTokens?.toLocaleString("en-US") ?? "?"}+ coins`} />
      )}
      {s.burnShare > 0 && <Row k="Burned" v={`${s.burnShare}% of the rest`} />}
      <Row k="Creator side" v={`${s.creatorShare}% of the rest`} />
      {s.slots.length > 0 && (
        <>
          <Row k="  You (creator slot)" v={`${creatorKeeps}% of the creator side`} />
          {s.slots
            .filter((x) => x.recipient.toLowerCase() !== me)
            .map((x) => (
              <Row key={x.recipient} k={`  ${who(x.recipient)}`} v={`${x.bps / 100}% of the creator side`} />
            ))}
        </>
      )}

      <p className="mb-1 mt-4 font-semibold">Out of every trade</p>
      <SplitRows label="Buy" t={s.buy} />
      <SplitRows label="Sell" t={s.sell} />
      <div className="mt-2 space-y-1 text-xs text-muted">
        <p>Where these numbers come from:</p>
        <p>
          Clanker&apos;s cut: {fee.live ? "read from the V5 factory on Base for this preview" : "Base could not be read, so these are the values Sparkz last read (9 Dec 2026)"}.
        </p>
        <p>
          The shares: the coin setup Empire Builder returned for this launch, read{" "}
          {new Date(p.readAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}, plus the
          reward wallet and dev buy you set. Empire Builder&apos;s docs set its share at a fixed 20%.
        </p>
        <p>
          These are settings of the Clanker and Empire Builder protocols, and they can change them. Sparkz
          shows them as read and makes no promise about them.
        </p>
      </div>

      <p className="mb-1 mt-4 font-semibold">Can it be undone?</p>
      <p className="text-xs text-muted">
        No. The coin, its supply, the pool and the tax are permanent. Later the coin admin can
        change only the image and description, and each reward slot&apos;s admin can point that
        slot at a new address.
      </p>

      {(s.problems.length > 0 || p.simulated) && (
        <div className="mt-4 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
          <p className="mb-1 font-semibold">Launch blocked</p>
          {s.problems.map((x) => (
            <p key={x}>{x}</p>
          ))}
          {p.simulated && <p>Simulation on Base failed: {p.simulated}</p>}
        </div>
      )}
      {s.problems.length === 0 && !p.simulated && (
        <p className="mt-4 text-xs text-green-400">Simulated on Base: this exact call would succeed.</p>
      )}
    </section>
  );
}

function SplitRows({ label, t }: { label: string; t: TradeSplit }) {
  const pct = (n: number) => `${Number(n.toFixed(4))}%`;
  const parts = [
    `Clanker ${pct(t.clanker)}`,
    `Empire ${pct(t.empire)}`,
    ...(t.holders > 0 ? [`holders ${pct(t.holders)}`] : []),
    ...(t.burn > 0 ? [`burned ${pct(t.burn)}`] : []),
    `creator side ${pct(t.creatorSide)}`,
  ];
  return <Row k={`${label} (${t.taxPct}% tax)`} v={parts.join(", ")} />;
}
