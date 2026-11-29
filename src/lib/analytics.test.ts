import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analyticsEnabled,
  buildEvent,
  emit,
  isReturnVisit,
  optedOut,
  serverContext,
  stripUrl,
  type AnalyticsEvent,
  type EventProps,
} from "./analytics";

// Usage analytics (ORD-1045 item 3): no personal field ever leaves in an event, and
// nothing is sent while the flag is off.
const ON = { enabled: true, optedOut: false, inShell: false };
const PERSONAL = {
  fid: 19640,
  wallet: "0x000000000000000000000000000000000000dEaD",
  email: "someone@example.com",
  name: "A Person",
  ip: "203.0.113.7",
  account_id: "acct_1",
  user_id: "u_1",
};
const PERSONAL_KEYS = Object.keys(PERSONAL);

function recorder() {
  const sent: { name: AnalyticsEvent; props: EventProps }[] = [];
  return { sent, send: (name: AnalyticsEvent, props: EventProps) => sent.push({ name, props }) };
}

test("the flag is on only for exactly 1", () => {
  assert.equal(analyticsEnabled("1"), true);
  for (const v of [undefined, "", "0", "true", "yes", " 1"]) assert.equal(analyticsEnabled(v), false, String(v));
});

test("unset flag in the test env reads as off", () => {
  assert.equal(process.env.NEXT_PUBLIC_SPARKZ_ANALYTICS, undefined);
  assert.equal(analyticsEnabled(), false);
});

for (const name of ["sign_up", "return_visit", "hearth_view", "back"] as const) {
  test(`${name} carries no personal field even when one is passed in`, () => {
    const { sent, send } = recorder();
    const fired = emit(name, { ...PERSONAL, kind: "waitlist", hearth: "zoostr" }, ON, send);
    assert.equal(fired, true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].name, name);
    for (const key of PERSONAL_KEYS) assert.equal(key in sent[0].props, false, `${name} leaked ${key}`);
    const values = JSON.stringify(sent[0].props);
    for (const v of Object.values(PERSONAL)) assert.equal(values.includes(String(v)), false);
  });
}

test("each event keeps only its own allowed props", () => {
  assert.deepEqual(buildEvent("sign_up", { kind: "team", fid: 1 }).props, { kind: "team" });
  assert.deepEqual(buildEvent("hearth_view", { hearth: "zoostr", wallet: "0xabc" }).props, { hearth: "zoostr" });
  assert.deepEqual(buildEvent("back", { hearth: "zoostr", fid: 1 }).props, {});
  assert.deepEqual(buildEvent("return_visit", { email: "someone@example.com" }).props, {});
});

test("a prop value outside its allowed shape is dropped", () => {
  assert.deepEqual(buildEvent("sign_up", { kind: "someone@example.com" }).props, {});
  assert.deepEqual(buildEvent("hearth_view", { hearth: "someone@example.com" }).props, {});
  assert.deepEqual(buildEvent("hearth_view", { hearth: 42 }).props, {});
  assert.deepEqual(buildEvent("hearth_view", { hearth: "x".repeat(65) }).props, {});
});

test("nothing fires while the flag is off", () => {
  const { sent, send } = recorder();
  for (const name of ["sign_up", "return_visit", "hearth_view", "back"] as const) {
    assert.equal(emit(name, { kind: "waitlist", hearth: "zoostr" }, { ...ON, enabled: false }, send), false);
  }
  assert.equal(sent.length, 0);
});

test("nothing fires on Do Not Track, Global Privacy Control or in the iPhone app", () => {
  const { sent, send } = recorder();
  assert.equal(emit("back", {}, { ...ON, optedOut: true }, send), false);
  assert.equal(emit("back", {}, { ...ON, inShell: true }, send), false);
  assert.equal(sent.length, 0);
});

test("opt-out signals", () => {
  assert.equal(optedOut({ doNotTrack: "1" }), true);
  assert.equal(optedOut({ doNotTrack: "yes" }), true);
  assert.equal(optedOut({ globalPrivacyControl: true }), true);
  assert.equal(optedOut({ globalPrivacyControl: "1" }), true);
  assert.equal(optedOut({ doNotTrack: "0", globalPrivacyControl: false }), false);
  assert.equal(optedOut({ doNotTrack: null }), false);
});

test("server context reads the flag, DNT, Sec-GPC and the app's user agent", () => {
  const web = new Headers({ "user-agent": "Mozilla/5.0 Safari" });
  assert.deepEqual(serverContext(web, "1"), { enabled: true, optedOut: false, inShell: false });
  assert.equal(serverContext(web, undefined).enabled, false);
  assert.equal(serverContext(new Headers({ dnt: "1" }), "1").optedOut, true);
  assert.equal(serverContext(new Headers({ "sec-gpc": "1" }), "1").optedOut, true);
  assert.equal(serverContext(new Headers({ "user-agent": "Mozilla/5.0 SparkzApp" }), "1").inShell, true);
});

test("return_visit only on a later day", () => {
  assert.equal(isReturnVisit(null, "2026-11-29"), false);
  assert.equal(isReturnVisit("2026-11-29", "2026-11-29"), false);
  assert.equal(isReturnVisit("2026-11-28", "2026-11-29"), true);
});

test("page view URLs lose the query string and hash", () => {
  assert.equal(stripUrl("https://trysparkz.com/profile?code=123456&email=a#x"), "https://trysparkz.com/profile");
  assert.equal(stripUrl("https://trysparkz.com/c/zoostr"), "https://trysparkz.com/c/zoostr");
  assert.equal(stripUrl("/c/zoostr?ref=1"), "/c/zoostr");
});
