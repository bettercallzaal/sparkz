// Live ETH to USD for the New bounty form. DISPLAY ONLY: it never changes the amount sent,
// and a failure just hides the USD line. No existing price source in the repo, so this reads
// Coinbase's public spot endpoint (no key, no account) through our own route.

export const ETH_USD_URL = "https://api.coinbase.com/v2/prices/ETH-USD/spot";

// Reads the price out of Coinbase's {"data":{"amount":"3012.45"}} reply. null on anything else.
export function parseEthUsd(body: unknown): number | null {
  const amount = (body as { data?: { amount?: unknown } } | null)?.data?.amount;
  const n = typeof amount === "string" ? Number(amount) : typeof amount === "number" ? amount : NaN;
  return Number.isFinite(n) && n > 0 && n < 10_000_000 ? n : null;
}

// Fetch with a short timeout; null on any failure (network, non-200, bad body).
export async function fetchEthUsd(fetcher: typeof fetch = fetch, timeoutMs = 4000): Promise<number | null> {
  try {
    const res = await fetcher(ETH_USD_URL, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json" } });
    if (!res.ok) return null;
    return parseEthUsd(await res.json());
  } catch {
    return null;
  }
}

// "about $6.02" for an ETH amount text like "0.002". null when the amount or price is unusable,
// so the caller shows nothing instead of a wrong number.
export function usdForEth(ethText: string, price: number | null): string | null {
  if (price === null) return null;
  const t = ethText.trim();
  if (!/^\d+(\.\d{1,18})?$/.test(t)) return null;
  const usd = Number(t) * price;
  if (!Number.isFinite(usd) || usd <= 0) return null;
  return `about $${usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
