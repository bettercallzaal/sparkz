import assert from "node:assert/strict";
import test from "node:test";
import { OG_TOKEN, readOgRespect, WeightUnavailableError, optimismWeightSource, ZorNotConfiguredError, zorConfig } from "./governance-weight";

test("reads only the OG balance with a fake Optimism RPC response", async () => {
  const wallet = "0x1111111111111111111111111111111111111111";
  const calls: unknown[] = [];
  const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { method: string; params: [{ to: string; data: string }] };
    calls.push(body);
    return new Response(JSON.stringify({ result: `0x${(42n * 10n ** 18n).toString(16)}` }), { status: 200 });
  }) as typeof fetch;

  assert.equal(await readOgRespect(wallet, { fetchImpl }), 42);
  assert.deepEqual(calls, [{
    jsonrpc: "2.0",
    id: 1,
    method: "eth_call",
    params: [{ to: OG_TOKEN, data: `0x70a08231${wallet.slice(2).toLowerCase().padStart(64, "0")}` }, "latest"],
  }]);
});

test("does not turn an unsuccessful OG RPC response into zero", async () => {
  const fetchImpl = (async () => new Response(JSON.stringify({ error: { message: "offline" } }), { status: 200 })) as typeof fetch;
  await assert.rejects(readOgRespect("0x1111111111111111111111111111111111111111", { fetchImpl }), WeightUnavailableError);
});

test("ZOR config defaults to the committed public values and allows per-field overrides", async () => {
  assert.deepEqual(zorConfig({}), { contract: "0x9885CCeEf7E8371Bf8d6f2413723D25917E7445c", tokenId: 0n });
  assert.deepEqual(zorConfig({ SPARKZ_ZOR_CONTRACT: "0x2222222222222222222222222222222222222222" }), {
    contract: "0x2222222222222222222222222222222222222222", tokenId: 0n,
  });
  assert.deepEqual(zorConfig({ SPARKZ_ZOR_TOKEN_ID: "7" }), {
    contract: "0x9885CCeEf7E8371Bf8d6f2413723D25917E7445c", tokenId: 7n,
  });
  assert.deepEqual(zorConfig({ SPARKZ_ZOR_CONTRACT: " ", SPARKZ_ZOR_TOKEN_ID: "" }), {
    contract: "0x9885CCeEf7E8371Bf8d6f2413723D25917E7445c", tokenId: 0n,
  });
  assert.equal(zorConfig({ SPARKZ_ZOR_CONTRACT: "bad" }), null);
  assert.equal(zorConfig({ SPARKZ_ZOR_TOKEN_ID: "-1" }), null);
  const configured = zorConfig({ SPARKZ_ZOR_CONTRACT: "0x2222222222222222222222222222222222222222", SPARKZ_ZOR_TOKEN_ID: "0" });
  assert.ok(configured);
  const calls: string[] = [];
  const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { params: [{ to: string }] };
    calls.push(body.params[0].to.toLowerCase());
    return new Response(JSON.stringify({ result: `0x${(body.params[0].to.toLowerCase() === OG_TOKEN.toLowerCase() ? 2n * 10n ** 18n : 5n).toString(16)}` }), { status: 200 });
  }) as typeof fetch;
  const source = optimismWeightSource({ fetchImpl, zor: configured });
  assert.deepEqual(await source.read("0x1111111111111111111111111111111111111111"), { og: 2, zor: 5 });
  assert.deepEqual(calls.sort(), [OG_TOKEN.toLowerCase(), configured.contract.toLowerCase()].sort());
  await assert.rejects(optimismWeightSource({ fetchImpl, zor: null }).read("0x1111111111111111111111111111111111111111"), ZorNotConfiguredError);
});
