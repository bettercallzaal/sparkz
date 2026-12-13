import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { consumeWebNonce, storeWebNonce } from "@/lib/web-nonce";

const KEY = "test-only-session-secret-0123456789abcdef";
let tables: FakeTables;
let before: string | undefined;

beforeEach(() => {
  before = process.env.SPARKZ_SESSION_SECRET;
  process.env.SPARKZ_SESSION_SECRET = KEY;
  tables = {};
  setServiceClientForTests(fakeClient(tables));
});

afterEach(() => {
  setServiceClientForTests(null);
  if (before === undefined) delete process.env.SPARKZ_SESSION_SECRET;
  else process.env.SPARKZ_SESSION_SECRET = before;
});

test("issue stores one hashed row with a 10 minute expiry, never the raw nonce", async () => {
  assert.equal(await storeWebNonce("abc123"), true);
  const rows = tables.email_sign_in_codes;
  assert.equal(rows.length, 1);
  assert.ok(!JSON.stringify(rows[0]).includes("abc123"));
  const ttl = new Date(rows[0].expires_at as string).getTime() - Date.now();
  assert.ok(ttl > 9 * 60 * 1000 && ttl <= 10 * 60 * 1000);
});

test("a stored nonce is consumed once", async () => {
  await storeWebNonce("abc123");
  assert.equal(await consumeWebNonce("abc123"), true);
  assert.equal(tables.email_sign_in_codes.length, 0);
});

test("consuming the same nonce twice fails the second time, even concurrently", async () => {
  await storeWebNonce("abc123");
  assert.equal(await consumeWebNonce("abc123"), true);
  assert.equal(await consumeWebNonce("abc123"), false);
  await storeWebNonce("def456");
  const both = await Promise.all([consumeWebNonce("def456"), consumeWebNonce("def456")]);
  assert.deepEqual(both.filter(Boolean).length, 1);
});

test("an expired or never issued nonce is refused", async () => {
  await storeWebNonce("abc123");
  tables.email_sign_in_codes[0].expires_at = new Date(Date.now() - 1000).toISOString();
  assert.equal(await consumeWebNonce("abc123"), false);
  assert.equal(await consumeWebNonce("never-issued"), false);
});

test("issuing sweeps expired rows", async () => {
  await storeWebNonce("old");
  tables.email_sign_in_codes[0].expires_at = new Date(Date.now() - 1000).toISOString();
  await storeWebNonce("new");
  assert.equal(tables.email_sign_in_codes.length, 1);
});

test("without a session secret nothing is issued or consumed", async () => {
  delete process.env.SPARKZ_SESSION_SECRET;
  assert.equal(await storeWebNonce("abc123"), false);
  assert.equal(await consumeWebNonce("abc123"), false);
});

test("a store failure throws (fails closed) on issue and on consume", async () => {
  const broken = { from: () => ({ delete: () => ({ lt: async () => ({ error: new Error("db down") }), eq: () => ({ eq: () => ({ gt: () => ({ select: async () => ({ data: null, error: new Error("db down") }) }) }) }) }) }) };
  setServiceClientForTests(broken);
  await assert.rejects(storeWebNonce("abc123"), /db down/);
  await assert.rejects(consumeWebNonce("abc123"), /db down/);
});
