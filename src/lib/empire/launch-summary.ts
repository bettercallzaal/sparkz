import { z } from "zod";

// Turns the Clanker V5 tokenConfig that Empire returns (plus the slots and dev buy Sparkz
// adds) into plain facts the owner reads BEFORE signing: the tax, who gets which share of
// it, the dev buy. Every share comes from the config itself; Clanker's own cut comes from
// the V5 factory's taxPolicy, read live in the browser, with the values below as fallback.
//
// Clanker v4 no longer takes new launches. V5 has no LP fees, vault, airdrop or locker:
// every buy and sell pays a tax. Clanker keeps its protocol cut of the tax, and the rest
// splits by share: burn, holders (dividends), integrator (Empire Builder), and the creator
// side, which can itself be split into 1 to 7 reward slots.

// Clanker V5 factory on Base (clanker-sdk 5.1.1, TAX_ADDRESSES[8453].factory).
export const CLANKER_V5_FACTORY_BASE = "0x572e88D3cD7f23E4241EB6ceDD96667271bF09A0";
export const BASE_CHAIN_ID = 8453;
// Read from the V5 factory's taxPolicy() on Base, 9 Dec 2026: Clanker keeps 10% of the tax,
// at least 0.5% and at most 1% of the trade. The preview reads it live; these are the fallback.
export const CLANKER_TAX_SHARE_PCT = 10;
export const CLANKER_MIN_TRADE_PCT = 0.5;
export const CLANKER_MAX_TRADE_PCT = 1;
// Empire Builder's own wallet. Under V5 Empire is paid as the integrator: a fixed 20% of
// the tax left after Clanker's cut (Empire API docs, get-token-config, and the deploy-empire
// receipt check, 9 Dec 2026). Any other integrator or share blocks the launch.
export const EMPIRE_FEE_WALLET = "0xa22434c246217E2a1ea0Eab8e5a510eE3caF8b66";
export const EMPIRE_INTEGRATOR_SHARE = 20;
// V5 tax bounds (taxPolicy taxFeeBounds): 1% to 10% each way.
export const MIN_TAX_PCT = 1;
export const MAX_TAX_PCT = 10;
export const MAX_REWARD_SLOTS = 7;

export interface ProtocolFee {
  taxSharePct: number; // Clanker's share of the tax
  minTradePct: number; // floor, as % of the trade
  maxTradePct: number; // ceiling, as % of the trade
  live: boolean; // true when read from Base for this preview
}

export const FALLBACK_PROTOCOL_FEE: ProtocolFee = {
  taxSharePct: CLANKER_TAX_SHARE_PCT,
  minTradePct: CLANKER_MIN_TRADE_PCT,
  maxTradePct: CLANKER_MAX_TRADE_PCT,
  live: false,
};

export interface RewardSlot {
  recipient: string;
  admin: string;
  bps: number; // share of the creator side, out of 10000
}

// What the launcher asked for on top of Empire's config. Anything not asked for blocks.
export interface LaunchExtras {
  slots?: { recipient: string; bps: number }[]; // other wallets on the creator side
  devBuyEth?: number;
  devBuyRecipient?: string;
}

export interface TradeSplit {
  taxPct: number;
  clanker: number;
  empire: number;
  burn: number;
  holders: number;
  creatorSide: number;
}

export interface LaunchSummary {
  name: string;
  symbol: string;
  image: string;
  tokenAdmin: string;
  buyFee: number;
  sellFee: number;
  burnShare: number; // % of the tax after Clanker
  holderShare: number;
  holderMinTokens: number | null; // whole tokens needed to earn dividends
  integrator: string;
  integratorShare: number;
  creatorShare: number;
  slots: RewardSlot[]; // empty = the whole creator side goes to tokenAdmin
  devBuy: { ethAmount: number; recipient: string } | null;
  antiSnipe: boolean;
  buy: TradeSplit;
  sell: TradeSplit;
  problems: string[]; // anything that should stop a launch
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const num = (v: unknown): number =>
  typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const ADDR = /^0x[0-9a-fA-F]{40}$/;
const round = (n: number) => Math.round(n * 10000) / 10000;

// Percent of one trade that goes where, for a tax rate in percent.
export function splitTrade(
  taxPct: number,
  shares: { burn: number; holders: number; empire: number },
  fee: ProtocolFee = FALLBACK_PROTOCOL_FEE,
): TradeSplit {
  if (!(taxPct > 0)) return { taxPct: 0, clanker: 0, empire: 0, burn: 0, holders: 0, creatorSide: 0 };
  const clanker = Math.min(taxPct, Math.min(fee.maxTradePct, Math.max(fee.minTradePct, (taxPct * fee.taxSharePct) / 100)));
  const rest = taxPct - clanker;
  const part = (s: number) => (rest * s) / 100;
  const creator = 100 - shares.burn - shares.holders - shares.empire;
  return {
    taxPct,
    clanker: round(clanker),
    empire: round(part(shares.empire)),
    burn: round(part(shares.burn)),
    holders: round(part(shares.holders)),
    creatorSide: round(part(creator)),
  };
}

// Keys a Clanker v4 config has and V5 refuses. Seeing any means Empire sent a v4 config.
const V4_ONLY = ["fees", "vault", "airdrop", "locker", "sniperFees", "poolPositions", "presale"];

export function summarizeTokenConfig(
  config: unknown,
  expect: { creator: string; empireWallet?: string; extras?: LaunchExtras; protocolFee?: ProtocolFee },
): LaunchSummary {
  // Always checked against Empire's real wallet unless a caller names another (tests).
  const empireWallet = expect.empireWallet ?? EMPIRE_FEE_WALLET;
  const extras = expect.extras ?? {};
  const c = obj(config);
  const problems: string[] = [];

  const v4Keys = V4_ONLY.filter((k) => c[k] !== undefined && c[k] !== null);
  const pool = obj(c.pool);
  if (Object.keys(pool).some((k) => k !== "pairedToken")) v4Keys.push("pool");
  if (v4Keys.length > 0) problems.push(`This is a Clanker v4 config (${v4Keys.join(", ")}), and v4 no longer launches`);
  const paired = str(pool.pairedToken);
  if (paired && paired !== "WETH") problems.push("The coin is paired with something other than ETH");

  const buyFee = num(c.buyFee);
  const sellFee = num(c.sellFee);
  for (const [label, v] of [
    ["Buy", buyFee],
    ["Sell", sellFee],
  ] as const) {
    if (!Number.isFinite(v) || v < MIN_TAX_PCT || v > MAX_TAX_PCT) {
      problems.push(`${label} tax must be between ${MIN_TAX_PCT}% and ${MAX_TAX_PCT}%`);
    }
  }

  const burnShare = Number.isFinite(num(c.burn)) ? num(c.burn) : 0;
  const div = c.dividends ? obj(c.dividends) : null;
  const holderShare = div && Number.isFinite(num(div.share)) ? num(div.share) : 0;
  let holderMinTokens: number | null = null;
  if (div) {
    try {
      holderMinTokens = Number(BigInt(String(div.minimumHolding)) / BigInt(10) ** BigInt(18));
    } catch {
      problems.push("The holder minimum in the config is not a number");
    }
  }

  const integ = obj(c.integrator);
  const integrator = str(integ.address);
  const integratorShare = Number.isFinite(num(integ.share)) ? num(integ.share) : 0;
  if (!integrator || !same(integrator, empireWallet) || integratorShare !== EMPIRE_INTEGRATOR_SHARE) {
    problems.push("Empire's share is missing or is not exactly 20% to Empire's own wallet");
  }
  const creatorShare = 100 - burnShare - holderShare - integratorShare;
  if (burnShare < 0 || holderShare < 0) problems.push("A tax share is below zero");
  if (creatorShare <= 0) problems.push("Nothing of the tax is left for the creator");

  const creator = expect.creator;
  const tokenAdmin = str(c.tokenAdmin);
  if (!same(tokenAdmin, creator)) problems.push("Token admin is not your connected wallet");

  // Reward slots: the creator side split between the creator and the wallets the launcher
  // named. Each wallet is its own slot's admin, so no one can move another's share.
  const list = Array.isArray(obj(c.rewards).recipients) ? (obj(c.rewards).recipients as unknown[]) : [];
  const slots: RewardSlot[] = list.map((r) => {
    const o = obj(r);
    return { recipient: str(o.recipient), admin: str(o.admin), bps: num(o.bps) };
  });
  const asked = extras.slots ?? [];
  if (slots.length > 0) {
    const total = slots.reduce((s, r) => s + (Number.isFinite(r.bps) ? r.bps : 0), 0);
    if (total !== 10000) problems.push(`Reward slots add up to ${total} bps, not 10000`);
    if (slots.length > MAX_REWARD_SLOTS) problems.push(`More than ${MAX_REWARD_SLOTS} reward slots`);
    if (!slots.some((s) => same(s.admin, creator) && same(s.recipient, creator))) {
      problems.push("Your wallet does not hold the creator slot");
    }
    for (const s of slots) {
      if (same(s.recipient, creator) && same(s.admin, creator)) continue;
      const want = asked.find((a) => same(a.recipient, s.recipient));
      if (!want) problems.push(`A reward slot pays ${s.recipient}, which you did not add`);
      else if (want.bps !== s.bps) problems.push(`The slot for ${s.recipient} is not the share you set`);
      if (!same(s.admin, s.recipient)) problems.push(`The slot for ${s.recipient} is controlled by another wallet`);
    }
    for (const a of asked) {
      if (!slots.some((s) => same(s.recipient, a.recipient))) problems.push(`The slot you added for ${a.recipient} is missing`);
    }
  } else if (asked.length > 0) {
    problems.push("The reward slots you added are missing");
  }

  // Dev buy: only the one the launcher asked for, to the wallet they named.
  let devBuy: LaunchSummary["devBuy"] = null;
  if (c.devBuy) {
    const d = obj(c.devBuy);
    const ethAmount = num(d.ethAmount);
    const recipient = str(d.recipient) || tokenAdmin;
    devBuy = { ethAmount, recipient };
    if (!extras.devBuyEth) problems.push("The config buys coins at launch, and you did not ask for a dev buy");
    else if (!(ethAmount > 0) || Math.abs(ethAmount - extras.devBuyEth) > 1e-12) problems.push("The dev buy is not the amount you set");
    const wantTo = extras.devBuyRecipient || creator;
    if (extras.devBuyEth && !same(recipient, wantTo)) problems.push("The dev buy goes to a wallet you did not name");
  } else if (extras.devBuyEth) {
    problems.push("The dev buy you asked for is missing");
  }

  const shares = { burn: burnShare, holders: holderShare, empire: integratorShare };
  const fee = expect.protocolFee ?? FALLBACK_PROTOCOL_FEE;
  return {
    name: str(c.name),
    symbol: str(c.symbol),
    image: str(c.image),
    tokenAdmin,
    buyFee,
    sellFee,
    burnShare,
    holderShare,
    holderMinTokens,
    integrator,
    integratorShare,
    creatorShare,
    slots,
    devBuy,
    antiSnipe: c.antiSnipeEnabled !== false,
    buy: splitTrade(buyFee, shares, fee),
    sell: splitTrade(sellFee, shares, fee),
    problems,
  };
}

// Sparkz's additions to Empire's config, made on the server so the server check covers
// them: the reward slots and the dev buy's recipient. Pure; returns a new object.
export function applyExtras(config: unknown, creator: string, extras: LaunchExtras): Obj {
  const c = { ...obj(config) };
  const slots = extras.slots ?? [];
  if (slots.length > 0) {
    const others = slots.reduce((s, x) => s + x.bps, 0);
    c.rewards = {
      recipients: [
        { recipient: creator, admin: creator, bps: 10000 - others },
        ...slots.map((s) => ({ recipient: s.recipient, admin: s.recipient, bps: s.bps })),
      ],
    };
  }
  if (extras.devBuyEth && c.devBuy) {
    c.devBuy = { ...obj(c.devBuy), recipient: extras.devBuyRecipient || creator };
  }
  return c;
}

// The token a Clanker V5 deploy tx created: the factory's Launched event names it
// (topics[1]). The supply mint (an ERC-20 Transfer from the zero address) is the fallback.
// keccak256("Launched(address,bytes32,address,address,uint256,int24)")
export const LAUNCHED_TOPIC = "0x207384e895174175cc774fe7f7457b37c382f27ebf53d37d5257b862f80eaf9c";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO_TOPIC = "0x" + "0".repeat(64);
export function tokenFromReceipt(logs: { address: string; topics: readonly string[] }[]): string | null {
  const launched = logs.find(
    (l) => same(l.address, CLANKER_V5_FACTORY_BASE) && l.topics[0] === LAUNCHED_TOPIC && typeof l.topics[1] === "string",
  );
  if (launched) return "0x" + launched.topics[1].slice(-40);
  const mint = logs.find((l) => l.topics[0] === TRANSFER && l.topics[1] === ZERO_TOPIC);
  return mint ? mint.address : null;
}

// The shape Sparkz accepts from Empire's /get-token-config before anything reaches the
// browser. Extra fields pass through untouched; these must exist.
const addr = z.string().regex(ADDR);
const pctNum = z.union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)]);
export const clankerTokenConfigSchema = z
  .object({
    name: z.string().min(1),
    symbol: z.string().min(1),
    image: z.string(),
    tokenAdmin: addr,
    buyFee: pctNum,
    sellFee: pctNum,
    integrator: z.object({ address: addr, share: pctNum }).passthrough(),
  })
  .passthrough();

// Server-side gate on Empire's answer: the schema, then every check the preview shows.
// Returns the reasons to refuse (empty = safe to hand to the owner's wallet).
export function tokenConfigRefusals(config: unknown, creator: string, extras: LaunchExtras = {}): string[] {
  const parsed = clankerTokenConfigSchema.safeParse(config);
  if (!parsed.success) return ["Empire's launch config is not in the expected Clanker V5 shape"];
  return summarizeTokenConfig(config, { creator, extras }).problems;
}
