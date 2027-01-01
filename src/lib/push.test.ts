import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { fakeClient } from "@/lib/db/fake-client";
import { setServiceClientForTests } from "@/lib/supabase/server";
import type { FakeTables } from "@/lib/db/fake-client";
import { PUSH_LIMITS, notifyBountyBackers, pushConfigured, pushMessage, sendPushToUsers } from "./push";

const names = ["FIREBASE_PROJECT_ID", "FIREBASE_CLIENT_EMAIL", "FIREBASE_PRIVATE_KEY"];
const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));

test("push remains off without Firebase credentials and does not send", async () => {
  const oldInfo = console.info;
  let disabledLogs = 0;
  console.info = (() => { disabledLogs++; }) as typeof console.info;
  try {
    for (const name of names) delete process.env[name];
    assert.equal(pushConfigured(), false);
    assert.equal(pushConfigured("ios"), false);
    assert.equal(pushConfigured("android"), false);
    assert.deepEqual(pushMessage("spark_claimed", "Test Hearth"), { title: "A Spark was claimed", body: "A new Spark was claimed on Test Hearth." });
    await sendPushToUsers(["fid:1"], "spark_claimed", "Test Hearth", "/c/test");
    assert.equal(disabledLogs, 1, "disabled push logs once");
  } finally {
    console.info = oldInfo;
    for (const name of names) { if (previous[name] === undefined) delete process.env[name]; else process.env[name] = previous[name]; }
  }
});

test("configured push sends device messages through FCM HTTP v1", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.FIREBASE_PROJECT_ID = "sparkz-test";
  process.env.FIREBASE_CLIENT_EMAIL = "push-test@example.invalid";
  process.env.FIREBASE_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const oldFetch = globalThis.fetch;
  const calls: { url: string; body: string }[] = [];
  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: String(init?.body ?? "") });
    return url.includes("oauth2.googleapis.com")
      ? new Response(JSON.stringify({ access_token: "test-access-token" }), { status: 200 })
      : new Response("{}", { status: 200 });
  }) as typeof fetch;
  setServiceClientForTests(fakeClient({ push_device_tokens: [
    { user_id: "fid:1", token: "registered-token", platform: "android" },
  ] }));
  try {
    assert.equal(pushConfigured(), true);
    await sendPushToUsers(["fid:1"], "spark_claimed", "Test Hearth", "/c/test");
    assert.equal(calls.length, 2);
    assert.match(calls[1].url, /fcm\.googleapis\.com\/v1\/projects\/sparkz-test\/messages:send$/);
    assert.deepEqual(JSON.parse(calls[1].body).message, {
      token: "registered-token",
      notification: { title: "A Spark was claimed", body: "A new Spark was claimed on Test Hearth." },
      data: { url: "/c/test" },
    });
  } finally {
    globalThis.fetch = oldFetch;
    setServiceClientForTests(null);
    for (const name of names) { if (previous[name] === undefined) delete process.env[name]; else process.env[name] = previous[name]; }
  }
});

// Runs fn with push on and Google stubbed. answer(token) is Google's reply to one send.
async function withGoogle(tables: FakeTables, answer: (token: string) => Response | Promise<Response>, fn: (seen: { oauth: number; sent: string[]; peak: number }) => Promise<void>) {
  // A new key each time, so no test sees another one's cached access token.
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.FIREBASE_PROJECT_ID = "sparkz-test";
  process.env.FIREBASE_CLIENT_EMAIL = "push-test@example.invalid";
  process.env.FIREBASE_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const oldFetch = globalThis.fetch;
  const oldError = console.error;
  const limits = { ...PUSH_LIMITS };
  const seen = { oauth: 0, sent: [] as string[], peak: 0 };
  let open = 0;
  console.error = (() => {}) as typeof console.error;
  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    if (String(input).includes("oauth2.googleapis.com")) {
      seen.oauth++;
      return new Response(JSON.stringify({ access_token: "test-access-token", expires_in: 3600 }), { status: 200 });
    }
    const token = JSON.parse(String(init?.body)).message.token as string;
    seen.sent.push(token);
    seen.peak = Math.max(seen.peak, ++open);
    try {
      await new Promise((resolve) => setTimeout(resolve, 1));
      return await answer(token);
    } finally { open--; }
  }) as typeof fetch;
  setServiceClientForTests(fakeClient(tables));
  try { await fn(seen); } finally {
    globalThis.fetch = oldFetch;
    console.error = oldError;
    Object.assign(PUSH_LIMITS, limits);
    setServiceClientForTests(null);
    for (const name of names) { if (previous[name] === undefined) delete process.env[name]; else process.env[name] = previous[name]; }
  }
}
const good = () => new Response("{}", { status: 200 });
const device = (user_id: string, token: string) => ({ id: token, user_id, token, platform: "ios" });

test("many devices share one access token and stay under the concurrency limit", async () => {
  const push_device_tokens = Array.from({ length: 60 }, (_, i) => device("fid:1", `t${i}`));
  await withGoogle({ push_device_tokens }, good, async (seen) => {
    await Promise.all([1, 2].map(() => sendPushToUsers(["fid:1"], "spark_claimed", "H", "/c/h")));
    await sendPushToUsers(["fid:1"], "spark_claimed", "H", "/c/h");
    assert.equal(seen.oauth, 1);
    assert.equal(seen.sent.length, 180);
    assert.ok(seen.peak <= PUSH_LIMITS.concurrency * 2, `peak ${seen.peak}`);
  });
});

test("no new sends start after the batch time is up", async () => {
  const push_device_tokens = Array.from({ length: 10 }, (_, i) => device("fid:1", `t${i}`));
  await withGoogle({ push_device_tokens }, () => new Promise((resolve) => setTimeout(() => resolve(good()), 40)), async (seen) => {
    PUSH_LIMITS.concurrency = 1;
    PUSH_LIMITS.batchMs = 50;
    await sendPushToUsers(["fid:1"], "spark_claimed", "H", "/c/h");
    assert.ok(seen.sent.length >= 1 && seen.sent.length < 10, `sent ${seen.sent.length}`);
  });
});

test("an unregistered token is deleted, other failures keep theirs, and every send is waited for", async () => {
  const tables: FakeTables = { push_device_tokens: ["gone", "wrong-project", "down", "slow"].map((t) => device("fid:1", t)) };
  let slowDone = false;
  await withGoogle(tables, async (token) => {
    if (token === "gone") return new Response(JSON.stringify({ error: { code: 404, status: "NOT_FOUND", details: [{ "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode: "UNREGISTERED" }] } }), { status: 404 });
    if (token === "wrong-project") return new Response(JSON.stringify({ error: { code: 404, status: "NOT_FOUND" } }), { status: 404 });
    if (token === "down") throw new Error("network");
    await new Promise((resolve) => setTimeout(resolve, 40));
    slowDone = true;
    return good();
  }, async () => {
    await sendPushToUsers(["fid:1"], "spark_claimed", "H", "/c/h");
    assert.equal(slowDone, true);
    assert.deepEqual(tables.push_device_tokens.map((r) => r.token), ["wrong-project", "down", "slow"]);
  });
});

const ACCT = "44444444-4444-4444-8444-444444444444";
function bountyTables(metadata: unknown): FakeTables {
  const people = ["fid:1", "fid:2", "fid:3", "fid:4", `acct:${ACCT}`];
  return {
    hearths: [{ id: "h", slug: "h", name: "H", metadata, owner_fid: 1, owner_wallet: null }],
    hearth_backers: [
      ...people.map((backer_id) => ({ hearth_id: "h", backer_id, kind: "backing" })),
      { hearth_id: "h", backer_id: "fid:9", kind: "boost" },
    ],
    // Owner 1 blocked 3, and blocked 5, who backed through the linked account. 4 blocked the owner.
    user_blocks: [
      { blocker_id: "fid:1", blocked_id: "fid:3" },
      { blocker_id: "fid:1", blocked_id: "fid:5" },
      { blocker_id: "fid:4", blocked_id: "fid:1" },
    ],
    account_identities: [{ account_id: ACCT, provider: "farcaster", subject: "5" }],
    push_device_tokens: [...people, "fid:9"].map((id) => device(id, id)),
  };
}

test("a bounty reaches backers only, and nobody with a block between them and the owner", async () => {
  await withGoogle(bountyTables({ review: "approved" }), good, async (seen) => {
    await notifyBountyBackers("h");
    assert.deepEqual(seen.sent.sort(), ["fid:1", "fid:2"]);
  });
});

test("a pending or rejected Hearth's bounty is told only to its owner", async () => {
  for (const review of ["pending", "rejected"]) {
    await withGoogle(bountyTables({ review }), good, async (seen) => {
      await notifyBountyBackers("h");
      assert.deepEqual(seen.sent, ["fid:1"]);
    });
  }
});

test("a failed block read notifies nobody", async () => {
  const tables = bountyTables({ review: "approved" });
  await withGoogle(tables, good, async (seen) => {
    const working = fakeClient(tables);
    setServiceClientForTests({ ...working, from: (table: string) => { if (table === "user_blocks") throw new Error("read failed"); return working.from(table); } });
    await notifyBountyBackers("h");
    assert.deepEqual(seen.sent, []);
  });
});
