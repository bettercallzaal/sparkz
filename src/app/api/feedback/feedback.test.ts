import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { feedbackIssue } from "@/lib/feedback";
import { resetMemoryLimits } from "@/lib/memory-limit";
import { POST } from "./route";

const realFetch = globalThis.fetch;
let calls: { url: string; init: RequestInit }[] = [];
let status = 201;

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new NextRequest("https://trysparkz.com/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  calls = [];
  status = 201;
  resetMemoryLimits();
  process.env.SPARKZ_FEEDBACK_GITHUB_TOKEN = "test-token";
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response("{}", { status });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.SPARKZ_FEEDBACK_GITHUB_TOKEN;
});

test("feedback opens an issue on the Sparkz repo", async () => {
  const res = await post({ text: "The Boost button does nothing", name: "Collin" });
  assert.equal(res.status, 201);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.github.com/repos/bettercallzaal/sparkz/issues");
  const sent = JSON.parse(String(calls[0].init.body));
  assert.equal(sent.title, "feedback: The Boost button does nothing");
  assert.match(sent.body, /Collin/);
});

test("off until the token is set, and nothing is sent", async () => {
  delete process.env.SPARKZ_FEEDBACK_GITHUB_TOKEN;
  assert.equal((await post({ text: "hello there" })).status, 404);
  assert.equal(calls.length, 0);
});

test("a refusal from GitHub is not reported as sent, and the token stays out of the answer", async () => {
  status = 401;
  const res = await post({ text: "hello there" });
  assert.equal(res.status, 502);
  assert.doesNotMatch(await res.text(), /test-token/);
});

test("empty, too long or unknown fields are refused", async () => {
  for (const bad of [null, {}, { text: "  hi  " }, { text: "x".repeat(3001) }, { text: "hello there", labels: ["x"] }]) {
    assert.equal((await post(bad)).status, 400);
  }
  assert.equal(calls.length, 0);
});

test("another site cannot post for a visitor", async () => {
  assert.equal((await post({ text: "hello there" }, { origin: "https://evil.example" })).status, 403);
});

test("a fourth message in ten minutes waits", async () => {
  for (let i = 0; i < 3; i++) assert.equal((await post({ text: "hello there" })).status, 201);
  assert.equal((await post({ text: "hello there" })).status, 429);
  assert.equal(calls.length, 3);
});

test("typed text cannot mention people or break out of its block", () => {
  const { title, body } = feedbackIssue({ text: "@zaal look\n```\n@everyone <img src=x>\n````", name: "@bob\n# big" });
  assert.equal(title.includes("@"), false);
  const lines = body.split("\n");
  const fence = lines.find((l) => l.startsWith("`"))!.replace("text", "");
  assert.equal(fence, "`````");
  // Opened once and closed once: the user's own backticks are shorter than the fence.
  assert.equal(lines.filter((l) => l === fence).length, 1);
  assert.match(body, /```text\n@bob # big\n```$/);
});

test("a token pasted with a line break is refused and never reaches the log", async () => {
  process.env.SPARKZ_FEEDBACK_GITHUB_TOKEN = "fake-first\nfake-second";
  const logged: string[] = [];
  const realError = console.error;
  console.error = (...args: unknown[]) => void logged.push(args.map(String).join(" "));
  try {
    assert.equal((await post({ text: "hello there" })).status, 404);
    assert.equal(calls.length, 0);
    // Even an error that quotes the header leaves only its name in the log.
    process.env.SPARKZ_FEEDBACK_GITHUB_TOKEN = "test-token";
    globalThis.fetch = (async () => {
      throw new TypeError('invalid header value "Bearer test-token"');
    }) as typeof fetch;
    assert.equal((await post({ text: "hello there" })).status, 502);
  } finally {
    console.error = realError;
  }
  assert.equal(logged.length, 1);
  assert.match(logged[0], /TypeError/);
  assert.doesNotMatch(logged[0], /test-token|fake-/);
});

test("web addresses are left out of the title and kept in the block", () => {
  const text = "see https://evil.example/x?a=1 and HTTP://b.example or www.c.example";
  const { title, body } = feedbackIssue({ text });
  assert.equal(title, "feedback: see [link] and [link] or [link]");
  assert.ok(body.includes(text));
});
