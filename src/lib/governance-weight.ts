// Vote weight, read-only (ORD-1743). Reads OG (an ERC-20) and ZOR (an ERC-1155, token id 0)
// balances for ONE wallet with eth_call on a public Optimism RPC. It never holds a key, never
// signs and never sends a transaction: the only RPC method used is eth_call.
//
// Contract addresses (Optimism, chain 10). Checked read-only on 2026-12-05:
//   OG  0x34cE89baA7E4a4B00E17F7E4C0cb97105C216957 - name() "ZAO RESPECT TOKEN", symbol() "ZAO",
//       decimals() 18. VERIFIED by an eth_call.
//   ZOR defaults to the public ERC-1155 contract and token id in zor-config.ts. The optional
//       SPARKZ_ZOR_CONTRACT and SPARKZ_ZOR_TOKEN_ID environment values override each field.
// The balance is read at the latest block when the vote is cast, not at a snapshot block.

import { ZOR_CONTRACT, ZOR_TOKEN_ID } from "./zor-config";

export interface Weight {
  og: number;
  zor: number;
}

/** Where a voter's weight comes from. Tests pass a fake; production uses optimismWeightSource. */
export interface WeightSource {
  read(wallet: string): Promise<Weight>;
}

export class WeightUnavailableError extends Error {}
export class ZorNotConfiguredError extends WeightUnavailableError {
  constructor() {
    super("ZOR weight source not configured");
  }
}

/** The committed public ZOR values with per-field env overrides, or null if an override is malformed. */
export function zorConfig(env: Record<string, string | undefined> = process.env): { contract: string; tokenId: bigint } | null {
  const contractOverride = env.SPARKZ_ZOR_CONTRACT?.trim();
  const idOverride = env.SPARKZ_ZOR_TOKEN_ID?.trim();
  const contract = contractOverride || ZOR_CONTRACT;
  const id = idOverride || String(ZOR_TOKEN_ID);
  if (!WALLET.test(contract) || !/^\d{1,30}$/.test(id)) return null;
  return { contract, tokenId: BigInt(id) };
}

const WALLET = /^0x[0-9a-fA-F]{40}$/;
export const OG_TOKEN = "0x34cE89baA7E4a4B00E17F7E4C0cb97105C216957";
export const OG_DECIMALS = 18;
export const DEFAULT_OP_RPC = "https://mainnet.optimism.io";

const pad = (hex: string) => hex.replace(/^0x/, "").toLowerCase().padStart(64, "0");

/** balanceOf(address) */
export function ogCallData(wallet: string): string {
  return "0x70a08231" + pad(wallet);
}
/** balanceOf(address,uint256) */
export function zorCallData(wallet: string, id: bigint): string {
  return "0x00fdd58e" + pad(wallet) + pad(id.toString(16));
}

/** A raw uint256 as a decimal number with `decimals` places. Exact until the final Number(). */
export function unitsToNumber(raw: bigint, decimals: number): number {
  const base = 10n ** BigInt(decimals);
  const whole = raw / base;
  const frac = (raw % base).toString().padStart(decimals, "0").slice(0, 6);
  return Number(`${whole}.${frac || "0"}`);
}

type Fetch = typeof fetch;

async function ethCall(rpc: string, to: string, data: string, f: Fetch): Promise<bigint> {
  const res = await f(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new WeightUnavailableError(`rpc http ${res.status}`);
  const json = (await res.json()) as { result?: string; error?: unknown };
  if (json.error || typeof json.result !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(json.result)) {
    throw new WeightUnavailableError("rpc answered without a balance");
  }
  return BigInt(json.result);
}

/** Read the OG Respect Token balance alone; independent of the optional ZOR vote source. */
export async function readOgRespect(wallet: string, opts: { rpcUrl?: string; fetchImpl?: Fetch } = {}): Promise<number> {
  if (!WALLET.test(wallet)) throw new WeightUnavailableError("not a wallet address");
  const rpc = opts.rpcUrl ?? process.env.SPARKZ_OP_RPC_URL ?? DEFAULT_OP_RPC;
  const f = opts.fetchImpl ?? fetch;
  try {
    const raw = await ethCall(rpc, OG_TOKEN, ogCallData(wallet), f);
    return unitsToNumber(raw, OG_DECIMALS);
  } catch (err) {
    if (err instanceof WeightUnavailableError) throw err;
    throw new WeightUnavailableError("rpc read failed");
  }
}

const OG_RESPECT_CACHE_MS = 5 * 60 * 1000;
const ogRespectCache = new Map<string, { expiresAt: number; value: Promise<number> }>();

/** Per-process five-minute cache, matching the public fetch revalidation window used by Boostr. */
export const cachedOgRespectSource = {
  read(wallet: string): Promise<number> {
    const key = wallet.toLowerCase();
    const now = Date.now();
    for (const [cachedWallet, entry] of ogRespectCache) {
      if (entry.expiresAt <= now) ogRespectCache.delete(cachedWallet);
    }
    const current = ogRespectCache.get(key);
    if (current && current.expiresAt > now) return current.value;
    const value = readOgRespect(key);
    const entry = { expiresAt: now + OG_RESPECT_CACHE_MS, value };
    ogRespectCache.set(key, entry);
    if (ogRespectCache.size > 1000) {
      const oldest = ogRespectCache.keys().next().value as string | undefined;
      if (oldest) ogRespectCache.delete(oldest);
    }
    void value.catch(() => {
      if (ogRespectCache.get(key) === entry) ogRespectCache.delete(key);
    });
    return value;
  },
};

const voteWeightCache = new Map<string, { expiresAt: number; value: Promise<Weight> }>();

/** Five-minute cache for the existing OG+ZOR vote read when ZOR is configured. */
export const cachedVoteWeightSource: WeightSource = {
  read(wallet: string): Promise<Weight> {
    const key = wallet.toLowerCase();
    const now = Date.now();
    for (const [cachedWallet, entry] of voteWeightCache) {
      if (entry.expiresAt <= now) voteWeightCache.delete(cachedWallet);
    }
    const current = voteWeightCache.get(key);
    if (current && current.expiresAt > now) return current.value;
    const value = weightSource().read(key);
    const entry = { expiresAt: now + OG_RESPECT_CACHE_MS, value };
    voteWeightCache.set(key, entry);
    if (voteWeightCache.size > 1000) {
      const oldest = voteWeightCache.keys().next().value as string | undefined;
      if (oldest) voteWeightCache.delete(oldest);
    }
    void value.catch(() => {
      if (voteWeightCache.get(key) === entry) voteWeightCache.delete(key);
    });
    return value;
  },
};

/** Real source: public RPC reads only. Any failure throws, so a failed read is never a zero. */
export function optimismWeightSource(opts: { rpcUrl?: string; fetchImpl?: Fetch; zor?: { contract: string; tokenId: bigint } | null } = {}): WeightSource {
  const rpc = opts.rpcUrl ?? process.env.SPARKZ_OP_RPC_URL ?? DEFAULT_OP_RPC;
  const f = opts.fetchImpl ?? fetch;
  return {
    async read(wallet: string): Promise<Weight> {
      if (!WALLET.test(wallet)) throw new WeightUnavailableError("not a wallet address");
      const zorCfg = opts.zor === undefined ? zorConfig() : opts.zor;
      if (!zorCfg) throw new ZorNotConfiguredError();
      try {
        const [og, zor] = await Promise.all([
          ethCall(rpc, OG_TOKEN, ogCallData(wallet), f),
          ethCall(rpc, zorCfg.contract, zorCallData(wallet, zorCfg.tokenId), f),
        ]);
        return { og: unitsToNumber(og, OG_DECIMALS), zor: Number(zor) };
      } catch (err) {
        if (err instanceof WeightUnavailableError) throw err;
        throw new WeightUnavailableError("rpc read failed");
      }
    },
  };
}

let override: WeightSource | null = null;
/** Tests only. */
export function setWeightSourceForTests(s: WeightSource | null): void {
  override = s;
}
export function weightSource(): WeightSource {
  return override ?? optimismWeightSource();
}
