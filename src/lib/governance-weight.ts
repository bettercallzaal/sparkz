// Vote weight, read-only (ORD-1743). Reads OG (an ERC-20) and ZOR (an ERC-1155, token id 0)
// balances for ONE wallet with eth_call on a public Optimism RPC. It never holds a key, never
// signs and never sends a transaction: the only RPC method used is eth_call.
//
// Contract addresses (Optimism, chain 10). Checked read-only on 2026-12-05:
//   OG  0x34cE89baA7E4a4B00E17F7E4C0cb97105C216957 - name() "ZAO RESPECT TOKEN", symbol() "ZAO",
//       decimals() 18. VERIFIED by an eth_call.
//   ZOR 0x9885CCeEf7E8371Bf8d6f2413723D25917E7445c - answers supportsInterface(ERC-1155) true.
//       An ERC-1155 has no name(), so the contract is NOT confirmed to be ZOR by name. The
//       address comes from the Optimism Fractal setup the governance page cites (ZOR is
//       erc1155 token 0). UNVERIFIED until Zaal confirms the address.
// The balance is read at the latest block when the vote is cast, not at a snapshot block.

export interface Weight {
  og: number;
  zor: number;
}

/** Where a voter's weight comes from. Tests pass a fake; production uses optimismWeightSource. */
export interface WeightSource {
  read(wallet: string): Promise<Weight>;
}

export class WeightUnavailableError extends Error {}

export const OG_TOKEN = "0x34cE89baA7E4a4B00E17F7E4C0cb97105C216957";
export const ZOR_TOKEN = "0x9885CCeEf7E8371Bf8d6f2413723D25917E7445c";
export const ZOR_TOKEN_ID = 0n;
export const OG_DECIMALS = 18;
export const DEFAULT_OP_RPC = "https://mainnet.optimism.io";

const WALLET = /^0x[0-9a-fA-F]{40}$/;
const pad = (hex: string) => hex.replace(/^0x/, "").toLowerCase().padStart(64, "0");

/** balanceOf(address) */
export function ogCallData(wallet: string): string {
  return "0x70a08231" + pad(wallet);
}
/** balanceOf(address,uint256) */
export function zorCallData(wallet: string, id: bigint = ZOR_TOKEN_ID): string {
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

/** Real source: public RPC reads only. Any failure throws, so a failed read is never a zero. */
export function optimismWeightSource(opts: { rpcUrl?: string; fetchImpl?: Fetch } = {}): WeightSource {
  const rpc = opts.rpcUrl ?? process.env.SPARKZ_OP_RPC_URL ?? DEFAULT_OP_RPC;
  const f = opts.fetchImpl ?? fetch;
  return {
    async read(wallet: string): Promise<Weight> {
      if (!WALLET.test(wallet)) throw new WeightUnavailableError("not a wallet address");
      try {
        const [og, zor] = await Promise.all([
          ethCall(rpc, OG_TOKEN, ogCallData(wallet), f),
          ethCall(rpc, ZOR_TOKEN, zorCallData(wallet), f),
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
