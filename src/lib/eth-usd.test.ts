import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEthUsd, fetchEthUsd, usdForEth } from "./eth-usd";

test("parseEthUsd reads the Coinbase spot shape", () => {
  assert.equal(parseEthUsd({ data: { amount: "3012.45", currency: "USD" } }), 3012.45);
});

test("parseEthUsd rejects junk", () => {
  const bad = [null, {}, { data: {} }, { data: { amount: "abc" } }, { data: { amount: "0" } }, { data: { amount: "-5" } }, { data: { amount: "1e99" } }];
  for (const b of bad) assert.equal(parseEthUsd(b), null);
});

test("fetchEthUsd returns the price on success", async () => {
  const f = (async () => new Response(JSON.stringify({ data: { amount: "2500" } }), { status: 200 })) as typeof fetch;
  assert.equal(await fetchEthUsd(f), 2500);
});

test("fetchEthUsd falls back to null on a bad status, bad body or a throw", async () => {
  assert.equal(await fetchEthUsd((async () => new Response("no", { status: 503 })) as typeof fetch), null);
  assert.equal(await fetchEthUsd((async () => new Response("not json", { status: 200 })) as typeof fetch), null);
  assert.equal(
    await fetchEthUsd((async () => {
      throw new Error("offline");
    }) as typeof fetch),
    null,
  );
});

test("usdForEth formats and hides when it cannot", () => {
  assert.equal(usdForEth("0.002", 3000), "about $6.00");
  assert.equal(usdForEth("1", 2500.5), "about $2,500.50");
  assert.equal(usdForEth("0.002", null), null);
  assert.equal(usdForEth("abc", 3000), null);
  assert.equal(usdForEth("", 3000), null);
  assert.equal(usdForEth("0", 3000), null);
});
