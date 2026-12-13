import { test } from "node:test";
import assert from "node:assert/strict";
import { checkGas, gasBlocksSign, LAUNCH_GAS_UNITS } from "./gas-precheck";

const GWEI = 10n ** 9n;

test("enough balance is ok and does not block", () => {
  const c = checkGas({ balanceWei: 10n ** 17n, maxFeePerGasWei: GWEI, valueWei: 0n });
  assert.equal(c.state, "ok");
  assert.equal(gasBlocksSign(c), false);
});

test("needed is value plus gas units times fee", () => {
  const c = checkGas({ balanceWei: 10n ** 18n, maxFeePerGasWei: 2n * GWEI, valueWei: 5n * 10n ** 16n });
  assert.equal(c.state === "ok" && c.neededWei, 5n * 10n ** 16n + LAUNCH_GAS_UNITS * 2n * GWEI);
});

test("a shortfall blocks Sign and says how much is missing", () => {
  const c = checkGas({ balanceWei: 1000n, maxFeePerGasWei: GWEI, valueWei: 0n });
  assert.equal(c.state, "short");
  assert.equal(gasBlocksSign(c), true);
  if (c.state === "short") {
    assert.equal(c.shortByWei, LAUNCH_GAS_UNITS * GWEI - 1000n);
    assert.match(c.message, /Not enough ETH on Base/);
  }
});

test("the dev buy value counts toward the need", () => {
  const c = checkGas({ balanceWei: 10n ** 17n, maxFeePerGasWei: GWEI, valueWei: 10n ** 18n });
  assert.equal(c.state, "short");
  if (c.state === "short") assert.match(c.message, /dev buy/);
});

test("a failed read is unknown and never blocks", () => {
  const c = checkGas({ balanceWei: null, maxFeePerGasWei: GWEI, valueWei: 0n });
  assert.equal(c.state, "unknown");
  assert.equal(gasBlocksSign(c), false);
  assert.equal(gasBlocksSign(null), false);
  assert.equal(checkGas({ balanceWei: 5n, maxFeePerGasWei: null, valueWei: 0n }).state, "unknown");
});
