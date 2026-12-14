import { createPublicClient, http, verifyMessage, type Address, type Hex } from "viem";
import { base, mainnet } from "viem/chains";
import { parseSiweMessage, validateSiweMessage } from "viem/siwe";

// Sign-In with Ethereum (EIP-4361) for the admin console, on viem's own siwe utilities
// (viem is already a dependency). Pure apart from the signature check, so it is
// unit-tested (siwe.test.ts). The route (/api/auth/siwe) supplies the server-issued
// nonce and then checks the recovered address against the admin allowlist.

// Chains a sign-in message may name: Ethereum mainnet (where zaal.eth lives) and Base
// (the network the Sparkz wallet config connects to). An EOA signature does not
// depend on the chain; pinning it stops a message minted for another chain's app.
export const SIWE_CHAIN_IDS: ReadonlySet<number> = new Set([1, 8453]);

// Smart wallets (Coinbase Smart Wallet, the Base app, an EIP-7702 account, a wallet not
// deployed yet) do not sign with a plain key: their signature is checked by the wallet's
// own contract (ERC-1271, ERC-6492). viem's standalone verifyMessage only knows a plain
// key and refuses every one of them, which is why an admin wallet could connect and still
// never sign in. So a plain-key check comes first (no network), and only when it fails is
// the chain the message names asked: the public client's verifyMessage covers ERC-1271,
// ERC-6492 and plain keys alike. Optional RPC overrides: SPARKZ_RPC_MAINNET, SPARKZ_RPC_BASE.
export type OnChainVerify = (args: { chainId: number; address: Address; message: string; signature: Hex }) => Promise<boolean>;

const defaultOnChainVerify: OnChainVerify = async ({ chainId, address, message, signature }) => {
  const chain = chainId === base.id ? base : mainnet;
  const rpc = chainId === base.id ? process.env.SPARKZ_RPC_BASE : process.env.SPARKZ_RPC_MAINNET;
  const client = createPublicClient({ chain, transport: http(rpc || undefined, { timeout: 10_000 }) });
  return client.verifyMessage({ address, message, signature });
};

let onChainVerify: OnChainVerify = defaultOnChainVerify;

/** Tests only: swap the chain call for a stub (null restores the real one). */
export function setOnChainVerifyForTests(fn: OnChainVerify | null): void {
  onChainVerify = fn ?? defaultOnChainVerify;
}

// A message must say when it expires, and must not claim to live longer than this.
export const SIWE_MAX_LIFETIME_MS = 10 * 60 * 1000;

// Verify a SIWE message + signature and return the signer's lowercased address.
// Throws on any failure. Checks, in order: parse, domain, nonce, chain, an explicit
// expiry no more than SIWE_MAX_LIFETIME_MS after issuance, validity window at `now`,
// then the signature: a plain key first, then the wallet's contract on the message's chain.
export async function verifySiweLogin(args: {
  message: string;
  signature: `0x${string}`;
  nonce: string;
  domain: string;
  now?: Date;
}): Promise<string> {
  const now = args.now ?? new Date();
  const parsed = parseSiweMessage(args.message);
  if (!parsed.address) throw new Error("no address");
  if (parsed.domain !== args.domain) throw new Error("domain mismatch");
  if (parsed.nonce !== args.nonce) throw new Error("nonce mismatch");
  if (typeof parsed.chainId !== "number" || !SIWE_CHAIN_IDS.has(parsed.chainId)) {
    throw new Error("chain not allowed");
  }
  if (!parsed.issuedAt || !parsed.expirationTime) throw new Error("expiry required");
  if (parsed.expirationTime.getTime() - parsed.issuedAt.getTime() > SIWE_MAX_LIFETIME_MS) {
    throw new Error("expiry too long");
  }
  if (parsed.issuedAt.getTime() > now.getTime() + 60_000) throw new Error("issued in the future");
  // Domain, nonce, notBefore and expirationTime against `now`.
  if (!validateSiweMessage({ message: parsed, domain: args.domain, nonce: args.nonce, time: now })) {
    throw new Error("message not valid now");
  }
  // A smart wallet signature is not a 65-byte key signature, so viem's plain check can
  // throw on it rather than return false: either way, fall through to the chain.
  const plain = await verifyMessage({
    address: parsed.address,
    message: args.message,
    signature: args.signature,
  }).catch(() => false);
  if (!plain) {
    const onChain = await onChainVerify({
      chainId: parsed.chainId,
      address: parsed.address,
      message: args.message,
      signature: args.signature,
    }).catch((err: unknown) => {
      throw new Error(`bad signature (chain check failed: ${(err as Error).message})`);
    });
    if (!onChain) throw new Error("bad signature");
  }
  return parsed.address.toLowerCase();
}
