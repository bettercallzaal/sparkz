// Pre-check before the coin launch asks the wallet to sign: does the connected wallet hold
// enough Base ETH for the launch's own value (the dev buy) plus gas? Read-only: the caller
// reads the balance and the fee, this decides. It never sends anything.

// A Clanker deploy costs a few million gas; this is a deliberately high estimate so the check
// errs toward telling the owner to top up rather than letting the wallet prompt fail.
export const LAUNCH_GAS_UNITS = 6_000_000n;

export type GasCheck =
  | { state: "ok"; neededWei: bigint }
  | { state: "short"; neededWei: bigint; shortByWei: bigint; message: string }
  | { state: "unknown"; message: string };

function eth(wei: bigint): string {
  const whole = wei / 10n ** 18n;
  const frac = (wei % 10n ** 18n).toString().padStart(18, "0").slice(0, 6).replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

// balanceWei / maxFeePerGasWei null means the read failed: "unknown", which never blocks
// Sign on its own (the wallet still shows its own check); only a measured shortfall does.
export function checkGas(input: {
  balanceWei: bigint | null;
  maxFeePerGasWei: bigint | null;
  valueWei: bigint;
  gasUnits?: bigint;
}): GasCheck {
  const { balanceWei, maxFeePerGasWei, valueWei } = input;
  if (balanceWei === null || maxFeePerGasWei === null) {
    return { state: "unknown", message: "Could not read your Base ETH balance. The wallet will check again when you sign." };
  }
  const needed = valueWei + (input.gasUnits ?? LAUNCH_GAS_UNITS) * maxFeePerGasWei;
  if (balanceWei >= needed) return { state: "ok", neededWei: needed };
  const shortBy = needed - balanceWei;
  return {
    state: "short",
    neededWei: needed,
    shortByWei: shortBy,
    message: `Not enough ETH on Base to launch. You hold ${eth(balanceWei)} ETH and the launch needs about ${eth(needed)} ETH (gas${valueWei > 0n ? " plus the dev buy" : ""}). Add about ${eth(shortBy)} ETH on Base, then try again.`,
  };
}

// Sign stays disabled only on a measured shortfall.
export function gasBlocksSign(c: GasCheck | null): c is Extract<GasCheck, { state: "short" }> {
  return c?.state === "short";
}
