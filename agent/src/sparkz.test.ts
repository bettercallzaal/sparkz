import { test } from "node:test";
import assert from "node:assert/strict";
import { SparkzClient } from "./sparkz.js";

// Contract with the Sparkz routes: /api/signals and /api/receipts take hearth_id, and
// POST /api/signals takes hearth_id in the body (flagSignalSchema). capsule_id is rejected.

function recorder() {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify({ ok: true, data: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { calls, client: new SparkzClient("https://example.test", "token", fetchImpl) };
}

test("listSignals asks for hearth_id", async () => {
  const { calls, client } = recorder();
  await client.listSignals("11111111-1111-4111-8111-111111111111");
  assert.equal(calls[0]?.url, "https://example.test/api/signals?hearth_id=11111111-1111-4111-8111-111111111111");
});

test("listReceipts asks for hearth_id", async () => {
  const { calls, client } = recorder();
  await client.listReceipts("11111111-1111-4111-8111-111111111111");
  assert.equal(calls[0]?.url, "https://example.test/api/receipts?hearth_id=11111111-1111-4111-8111-111111111111");
});

test("flagSignal posts hearth_id and no capsule_id", async () => {
  const { calls, client } = recorder();
  await client.flagSignal({ hearth_id: "11111111-1111-4111-8111-111111111111", text: "a moment" });
  const body = JSON.parse(String(calls[0]?.init?.body)) as Record<string, unknown>;
  assert.equal(calls[0]?.init?.method, "POST");
  assert.equal(body.hearth_id, "11111111-1111-4111-8111-111111111111");
  assert.equal("capsule_id" in body, false);
});
