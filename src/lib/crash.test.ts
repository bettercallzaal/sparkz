import { test } from "node:test";
import assert from "node:assert/strict";
import {
  REDACTED,
  clientDsn,
  crashEnabled,
  scrubBreadcrumb,
  scrubEvent,
  scrubString,
  sentryOptions,
  serverDsn,
  stripUrl,
} from "./crash";

// Crash tracking (ORD-1045 item 4): no personal field leaves in a report, and nothing loads
// while no DSN is set.
const WALLET = "0x000000000000000000000000000000000000dEaD";
const EMAIL = "someone@example.com";
const CODE = "abc123secretcode";
const STATE = "xyzstatevalue99";

function fullEvent(): Record<string, unknown> {
  return {
    message: `failed for ${EMAIL} wallet ${WALLET} fid=19640`,
    user: { id: "u_1", email: EMAIL, ip_address: "203.0.113.7" },
    server_name: "host-1",
    request: {
      url: `https://trysparkz.com/api/auth/callback?code=${CODE}&state=${STATE}#frag`,
      query_string: `code=${CODE}&state=${STATE}`,
      cookies: { sparkz_session: "sess-secret" },
      headers: { cookie: "sparkz_session=sess-secret", authorization: "Bearer tok" },
      data: { email: EMAIL, otp: "123456" },
    },
    exception: {
      values: [{ type: "Error", value: `bad token for ${EMAIL} at /verify?token=magictok1&x=1` }],
    },
    tags: { where: "auth.callback", wallet: WALLET },
    extra: { fid: 19640, note: `fid: 19640 and ${WALLET}` },
    breadcrumbs: [
      { category: "fetch", data: { url: `/api/me?email=${EMAIL}`, status_code: 500 }, message: "x" },
      { category: "xhr", data: { url: "/api/boost", method: "POST" } },
      { category: "navigation", data: { from: `/a?code=${CODE}`, to: "/b" }, message: `to ${EMAIL}` },
    ],
  };
}

type Scrub = (e: Record<string, unknown>) => Record<string, unknown>;
type Check = { name: string; run: (scrub: Scrub) => boolean };

// Each check returns true when nothing leaked. The same list runs against the real scrubber
// (all must pass) and against a pass-through (the red control: they must fail).
const CHECKS: Check[] = [
  { name: "user is dropped", run: (s) => !("user" in s(fullEvent())) },
  {
    name: "cookies are dropped",
    run: (s) => !("cookies" in ((s(fullEvent()).request as Record<string, unknown>) ?? {})),
  },
  {
    name: "headers are dropped",
    run: (s) => !("headers" in ((s(fullEvent()).request as Record<string, unknown>) ?? {})),
  },
  {
    name: "request body is dropped",
    run: (s) => !("data" in ((s(fullEvent()).request as Record<string, unknown>) ?? {})),
  },
  {
    name: "query string is dropped",
    run: (s) => {
      const r = s(fullEvent()).request as Record<string, unknown>;
      return !("query_string" in r) && !String(r.url).includes("?") && !String(r.url).includes("#");
    },
  },
  {
    name: "fetch and xhr breadcrumb data is dropped",
    run: (s) => {
      const crumbs = s(fullEvent()).breadcrumbs as Record<string, unknown>[];
      return !("data" in crumbs[0]) && !("data" in crumbs[1]);
    },
  },
  {
    name: "other breadcrumb values are scrubbed",
    run: (s) => {
      const text = JSON.stringify((s(fullEvent()).breadcrumbs as unknown[])[2]);
      return !text.includes(CODE) && !text.includes(EMAIL);
    },
  },
  { name: "FID is redacted", run: (s) => !JSON.stringify(s(fullEvent())).includes("19640") },
  { name: "wallet is redacted", run: (s) => !JSON.stringify(s(fullEvent())).toLowerCase().includes(WALLET.toLowerCase()) },
  { name: "email is redacted", run: (s) => !JSON.stringify(s(fullEvent())).includes(EMAIL) },
  {
    name: "magic link token is redacted",
    run: (s) => !JSON.stringify(s(fullEvent())).includes("magictok1"),
  },
  {
    name: "OAuth code and state are redacted",
    run: (s) => {
      const text = JSON.stringify(s(fullEvent()));
      return !text.includes(CODE) && !text.includes(STATE);
    },
  },
];

for (const check of CHECKS) {
  test(`scrubEvent: ${check.name}`, () => {
    assert.equal(check.run(scrubEvent), true);
  });
}

const passThrough: Scrub = (e) => e;

for (const check of CHECKS) {
  test(`red control: without the scrubber, "${check.name}" fails`, () => {
    assert.equal(check.run(passThrough), false);
  });
}

test("scrubEvent does not mutate its input", () => {
  const e = fullEvent();
  const before = JSON.stringify(e);
  scrubEvent(e);
  assert.equal(JSON.stringify(e), before);
});

test("scrubEvent keeps what a developer needs", () => {
  const out = scrubEvent(fullEvent());
  const ex = out.exception as { values: { type: string; value: string }[] };
  assert.equal(ex.values[0].type, "Error");
  assert.ok(ex.values[0].value.includes(REDACTED));
  assert.equal((out.tags as Record<string, string>).where, "auth.callback");
  assert.equal((out.request as Record<string, string>).url, "https://trysparkz.com/api/auth/callback");
});

test("scrubString and scrubBreadcrumb on plain input", () => {
  assert.equal(scrubString("nothing personal here"), "nothing personal here");
  assert.equal(scrubString(`mail ${EMAIL}`), `mail ${REDACTED}`);
  assert.equal(scrubBreadcrumb({ category: "fetch", data: { url: "/x" } }).data, undefined);
});

test("the DSN is on for any non-empty value and off otherwise", () => {
  assert.equal(crashEnabled("https://k@o1.ingest.sentry.io/1"), true);
  for (const v of [undefined, "", "   "]) assert.equal(crashEnabled(v), false, String(v));
});

test("no DSN in the test env reads as off", () => {
  assert.equal(clientDsn(), undefined);
  assert.equal(serverDsn(), undefined);
  assert.equal(crashEnabled(clientDsn()), false);
  assert.equal(crashEnabled(serverDsn()), false);
});

test("settings: no default PII, no tracing, scrubbers wired", () => {
  const o = sentryOptions("https://k@o1.ingest.sentry.io/1");
  assert.equal(o.sendDefaultPii, false);
  assert.equal(o.tracesSampleRate, 0);
  assert.equal("replaysSessionSampleRate" in o, false);
  assert.equal("integrations" in o, false);
  assert.equal("user" in o.beforeSend(fullEvent()), false);
});

test("stripUrl drops the query string and hash", () => {
  assert.equal(stripUrl("https://trysparkz.com/profile?code=123456&email=a#x"), "https://trysparkz.com/profile");
  assert.equal(stripUrl("/c/zoostr?ref=1"), "/c/zoostr");
});
