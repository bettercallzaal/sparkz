import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { fakeClient } from "@/lib/db/fake-client";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { pushConfigured, pushMessage, sendPushToUsers } from "./push";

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
