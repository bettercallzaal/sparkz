import assert from "node:assert/strict";
import test from "node:test";
import { OG_TOKEN, readOgRespect, WeightUnavailableError } from "./governance-weight";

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
