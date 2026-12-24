import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLANKER_V5_FACTORY_BASE,
  EMPIRE_FEE_WALLET,
  LAUNCHED_TOPIC,
  applyExtras,
  splitTrade,
  summarizeTokenConfig,
  tokenConfigRefusals,
  tokenFromReceipt,
} from "./launch-summary";

const me = "0x1111111111111111111111111111111111111111";
const empire = EMPIRE_FEE_WALLET;
const stranger = "0x2222222222222222222222222222222222222222";
const pool = "0x3333333333333333333333333333333333333333";

// The shape Empire's get-token-config returns for clankerVersion "v5".
const config = {
  name: "DJ ZAO",
  symbol: "DJZAO",
  image: "https://example.com/z.png",
  tokenAdmin: me,
  chainId: 8453,
  buyFee: 2,
  sellFee: 2,
  burn: 0,
  integrator: { address: empire, share: 20 },
  antiSnipeEnabled: true,
};

test("a plain V5 config passes: Clanker 0.5%, Empire 0.3%, creator side 1.2% of a 2% trade", () => {
  const s = summarizeTokenConfig(config, { creator: me });
  assert.deepEqual(s.problems, []);
  assert.equal(s.creatorShare, 80);
  assert.deepEqual(s.buy, { taxPct: 2, clanker: 0.5, empire: 0.3, burn: 0, holders: 0, creatorSide: 1.2 });
});

test("Clanker's cut is 10% of the tax, floored at 0.5% and capped at 1% of the trade", () => {
  const shares = { burn: 0, holders: 0, empire: 20 };
  assert.equal(splitTrade(1, shares).clanker, 0.5);
  assert.equal(splitTrade(7, shares).clanker, 0.7);
  assert.equal(splitTrade(10, shares).clanker, 1);
  assert.equal(splitTrade(10, shares).empire, 1.8);
});

test("holders and burn come out of the creator side, after Empire's 20%", () => {
  const s = summarizeTokenConfig(
    { ...config, burn: 10, dividends: { share: 5, minimumHolding: "10000000000000000000000" } },
    { creator: me },
  );
  assert.deepEqual(s.problems, []);
  assert.equal(s.creatorShare, 65);
  assert.equal(s.holderMinTokens, 10000);
  assert.equal(s.buy.holders, 0.075);
  assert.equal(s.buy.burn, 0.15);
});

test("a token admin that is not the connected wallet blocks the launch", () => {
  const s = summarizeTokenConfig({ ...config, tokenAdmin: empire }, { creator: me });
  assert.ok(s.problems.some((p) => p.includes("Token admin")));
});

test("a stranger as integrator, or Empire at any share but 20%, is refused", () => {
  const swapped = summarizeTokenConfig({ ...config, integrator: { address: stranger, share: 20 } }, { creator: me });
  assert.ok(swapped.problems.some((p) => p.includes("Empire's share")));
  const greedy = summarizeTokenConfig({ ...config, integrator: { address: empire, share: 30 } }, { creator: me });
  assert.ok(greedy.problems.some((p) => p.includes("Empire's share")));
  const none = summarizeTokenConfig({ ...config, integrator: undefined }, { creator: me });
  assert.ok(none.problems.some((p) => p.includes("Empire's share")));
});

test("a Clanker v4 config is refused: v4 no longer launches", () => {
  const v4 = { ...config, fees: { type: "dynamic" }, vault: { percentage: 30 } };
  assert.ok(summarizeTokenConfig(v4, { creator: me }).problems.some((p) => p.includes("v4")));
  assert.ok(tokenConfigRefusals({ name: "x", symbol: "X", image: "", tokenAdmin: me, rewards: {} }, me)[0].includes("V5"));
});

test("a tax outside 1% to 10% is refused", () => {
  assert.ok(summarizeTokenConfig({ ...config, sellFee: 15 }, { creator: me }).problems.some((p) => p.includes("Sell tax")));
});

test("a reward slot the launcher added passes; one they did not add is refused", () => {
  const extras = { slots: [{ recipient: pool, bps: 2500 }] };
  const withSlot = applyExtras(config, me, extras);
  const s = summarizeTokenConfig(withSlot, { creator: me, extras });
  assert.deepEqual(s.problems, []);
  assert.deepEqual(
    s.slots.map((x) => [x.recipient, x.admin, x.bps]),
    [
      [me, me, 7500],
      [pool, pool, 2500],
    ],
  );
  // The same config, but nobody asked for the slot.
  assert.ok(summarizeTokenConfig(withSlot, { creator: me }).problems.some((p) => p.includes("did not add")));
  // A slot whose admin is someone else could be redirected by them.
  const hijack = { ...withSlot, rewards: { recipients: [{ recipient: me, admin: me, bps: 7500 }, { recipient: pool, admin: stranger, bps: 2500 }] } };
  assert.ok(summarizeTokenConfig(hijack, { creator: me, extras }).problems.some((p) => p.includes("another wallet")));
});

test("slots that do not add to 10000 bps, or leave out the creator, are refused", () => {
  const extras = { slots: [{ recipient: pool, bps: 2500 }] };
  const short = { ...config, rewards: { recipients: [{ recipient: pool, admin: pool, bps: 2500 }] } };
  const p = summarizeTokenConfig(short, { creator: me, extras }).problems;
  assert.ok(p.some((x) => x.includes("10000")));
  assert.ok(p.some((x) => x.includes("creator slot")));
});

test("a dev buy passes only when asked for, at the amount set, to the wallet named", () => {
  const extras = { devBuyEth: 0.05, devBuyRecipient: pool };
  const empireCfg = { ...config, devBuy: { ethAmount: 0.05 } };
  const ok = summarizeTokenConfig(applyExtras(empireCfg, me, extras), { creator: me, extras });
  assert.deepEqual(ok.problems, []);
  assert.deepEqual(ok.devBuy, { ethAmount: 0.05, recipient: pool });
  // Not asked for.
  assert.ok(summarizeTokenConfig(empireCfg, { creator: me }).problems.some((p) => p.includes("did not ask")));
  // Wrong amount.
  const more = applyExtras({ ...config, devBuy: { ethAmount: 1 } }, me, extras);
  assert.ok(summarizeTokenConfig(more, { creator: me, extras }).problems.some((p) => p.includes("amount")));
  // Asked for but missing.
  assert.ok(summarizeTokenConfig(config, { creator: me, extras }).problems.some((p) => p.includes("missing")));
  // No recipient named: it goes to the creator.
  const mine = summarizeTokenConfig(applyExtras(empireCfg, me, { devBuyEth: 0.05 }), { creator: me, extras: { devBuyEth: 0.05 } });
  assert.deepEqual(mine.problems, []);
  assert.equal(mine.devBuy?.recipient, me);
});

test("the token is the one the V5 factory's Launched event names", () => {
  const T = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  const Z = "0x" + "0".repeat(64);
  const token = "0x4444444444444444444444444444444444444b07";
  const launched = {
    address: CLANKER_V5_FACTORY_BASE.toLowerCase(),
    topics: [LAUNCHED_TOPIC, "0x" + "0".repeat(24) + token.slice(2), "0x" + "ab".repeat(32), "0x" + "0".repeat(24) + me.slice(2)],
  };
  // A dev buy mints nothing, but a Transfer from zero by another contract must not win.
  const decoy = { address: "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef", topics: [T, Z] };
  assert.equal(tokenFromReceipt([decoy, launched]), token);
  // No factory log: fall back to the supply mint.
  assert.equal(tokenFromReceipt([{ address: "0xtoken", topics: [T, Z] }]), "0xtoken");
  assert.equal(tokenFromReceipt([]), null);
});
