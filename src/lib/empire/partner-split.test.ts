import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPIRE_FEE_WALLET, summarizeTokenConfig, tokenConfigRefusals } from "./launch-summary";
import { applyPartnerSplit, songchainnSplitFor, type PartnerSplit } from "./partner-split";

const me = "0x1111111111111111111111111111111111111111";
const fan = "0x4444444444444444444444444444444444444444";
const conv = "0x5555555555555555555555555555555555555555";
const stranger = "0x2222222222222222222222222222222222222222";
const empire = EMPIRE_FEE_WALLET;

const split: PartnerSplit = { fanPool: fan, converter: conv, fanBps: 500, converterBps: 500 };

const config = {
  name: "Song",
  symbol: "SONG",
  image: "https://example.com/s.png",
  tokenAdmin: me,
  fees: { type: "dynamic", baseFee: 100, maxFee: 220 },
  vault: { percentage: 0, lockupDuration: 0, vestingDuration: 0 },
  rewards: {
    recipients: [
      { admin: me, recipient: me, bps: 8000, token: "Both" },
      { admin: empire, recipient: empire, bps: 2000, token: "Both" },
    ],
  },
};

const env = { SPARKZ_SONGCHAINN_FAN_POOL: fan, SPARKZ_SONGCHAINN_CONVERTER: conv };

test("only a SONGCHAINN Hearth with both wallets set gets a split", () => {
  assert.ok(songchainnSplitFor({ metadata: { partner: "songchainn" } }, env));
  assert.equal(songchainnSplitFor({ metadata: {} }, env), null);
  assert.equal(songchainnSplitFor({ metadata: { partner: "songchainn" } }, { SPARKZ_SONGCHAINN_FAN_POOL: fan }), null);
  assert.equal(
    songchainnSplitFor({ metadata: { partner: "songchainn" } }, { SPARKZ_SONGCHAINN_FAN_POOL: fan, SPARKZ_SONGCHAINN_CONVERTER: fan }),
    null,
  );
});

test("the creator's 8000 becomes artist 7200, fan pool 400, buyer 400; Empire keeps 2000", () => {
  const out = applyPartnerSplit(config, me, split) as typeof config;
  const bps = Object.fromEntries(out.rewards.recipients.map((r) => [r.recipient, r.bps]));
  assert.deepEqual(bps, { [me]: 7200, [empire]: 2000, [fan]: 400, [conv]: 400 });
  assert.deepEqual(tokenConfigRefusals(out, me, split), []);
  // Of ALL trading fees after Clanker's 20%: artist 57.6%, Empire 16%, fans 3.2%, buyer 3.2%.
  const s = summarizeTokenConfig(out, { creator: me, partner: split });
  assert.deepEqual(s.recipients.map((r) => r.pctOfTradingFees), [57.6, 16, 3.2, 3.2]);
});

test("Empire's two-row creator split is re-split row by row and still adds to 10000", () => {
  const two = {
    ...config,
    rewards: {
      recipients: [
        { admin: me, recipient: me, bps: 6000 },
        { admin: me, recipient: me, bps: 2000 },
        { admin: empire, recipient: empire, bps: 2000 },
      ],
    },
  };
  const out = applyPartnerSplit(two, me, split) as typeof config;
  const total = out.rewards.recipients.reduce((s, r) => s + r.bps, 0);
  assert.equal(total, 10000);
  assert.deepEqual(tokenConfigRefusals(out, me, split), []);
});

test("partner wallets are refused on a Hearth that is not SONGCHAINN's", () => {
  const out = applyPartnerSplit(config, me, split);
  assert.ok(tokenConfigRefusals(out, me, null).length > 0);
});

test("a partner share larger than agreed is refused", () => {
  const greedy = {
    ...config,
    rewards: {
      recipients: [
        { admin: me, recipient: me, bps: 6000 },
        { admin: empire, recipient: empire, bps: 2000 },
        { admin: fan, recipient: fan, bps: 1000 },
        { admin: conv, recipient: conv, bps: 1000 },
      ],
    },
  };
  assert.ok(tokenConfigRefusals(greedy, me, split).some((p) => p.includes("larger than agreed")));
});

test("a stranger next to the partner wallets is still refused", () => {
  const out = applyPartnerSplit(config, me, split) as typeof config;
  const sneaky = {
    ...out,
    rewards: {
      recipients: [
        ...out.rewards.recipients.map((r) => (r.recipient === me ? { ...r, bps: r.bps - 100 } : r)),
        { admin: stranger, recipient: stranger, bps: 100 },
      ],
    },
  };
  assert.ok(tokenConfigRefusals(sneaky, me, split).length > 0);
});

test("Empire's 2000 is never touched by the split", () => {
  const out = applyPartnerSplit(config, me, split) as typeof config;
  assert.equal(out.rewards.recipients.find((r) => r.recipient === empire)?.bps, 2000);
});
