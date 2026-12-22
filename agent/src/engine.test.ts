// Tests for the agent's pure judgment: the draft scorer and the autonomy gate.
// Run: npm test  (node --test via tsx)

import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreDraft, pickBest } from "./score.js";
import { decide, runOnce, type EngineDeps } from "./engine.js";
import { loadConfig, parsePollInterval, type Config } from "./config.js";
import type { Capsule, Draft, Signal, SparkzClient } from "./sparkz.js";

const capsule = { name: "Zoostr" } as Capsule;
const draft = (id: string, text: string): Draft => ({
  id,
  signal_id: "s1",
  draft_text: text,
  rank: 1,
  chosen: false,
});

test("scoreDraft rewards a clean, well-sized, grounded cast", () => {
  const s = scoreDraft(
    draft("a", "Zoostr just packed a surprise midnight set - the room felt it. Back the work."),
    capsule,
  );
  assert.ok(s.score > 0.7, `expected high score, got ${s.score}`);
  assert.ok(s.reasons.includes("mentions the Capsule"));
});

test("scoreDraft sinks moon talk / token shilling", () => {
  const s = scoreDraft(draft("b", "Zoostr token to the moon, 100x, ape in and buy now!"), capsule);
  assert.ok(s.score < 0.4, `expected low score, got ${s.score}`);
});

test("scoreDraft penalizes over-cast-limit length", () => {
  const s = scoreDraft(draft("c", "x".repeat(400)), capsule);
  assert.ok(s.reasons.some((r) => r.includes("over cast limit")));
  assert.ok(s.score < 0.4);
});

test("scoreDraft gives an empty draft a zero", () => {
  assert.equal(scoreDraft(draft("d", "   "), capsule).score, 0);
});

test("pickBest returns the strongest draft", () => {
  const picked = pickBest(
    [
      draft("a", "buy now, moon, 100x, presale!!!"),
      draft("b", "Zoostr surprised the room with a midnight set. That is the spark - back the work."),
      draft("c", "OK"),
    ],
    capsule,
  );
  assert.ok(picked);
  assert.equal(picked!.best.draft.id, "b");
});

test("pickBest discounts confidence on a near-tie", () => {
  const near = pickBest(
    [draft("a", "Zoostr lit up the room tonight, back the work"), draft("b", "Zoostr lit up the room tonight, back the art")],
    capsule,
  )!;
  const clear = pickBest(
    [draft("a", "Zoostr lit up the room tonight, back the work"), draft("b", "moon 100x buy now presale")],
    capsule,
  )!;
  assert.ok(near.confidence <= clear.confidence);
});

test("decide: propose tier never publishes", () => {
  assert.equal(decide("propose", 0.99, 0.5), "propose");
});

test("decide: auto tier always publishes", () => {
  assert.equal(decide("auto", 0.01, 0.5), "publish");
});

test("decide: confidence tier respects the threshold", () => {
  assert.equal(decide("confidence", 0.8, 0.75), "publish");
  assert.equal(decide("confidence", 0.7, 0.75), "propose");
});

// --- ORD-2470: proposals ping once, poll interval is validated, casts are capped ---

const goodText = "Zoostr surprised the room with a midnight set. That is the spark - back the work.";
const silent = { info() {}, warn() {} };

function fakeDeps(over: Partial<Config>, signals: Signal[]) {
  const approvals: string[] = [];
  const sparkz = {
    getCapsuleBySlug: async () => ({ id: "h1", slug: "zoostr", name: "Zoostr" }) as Capsule,
    listSignals: async () => signals,
    approveDraft: async (input: { signal_id: string }) => {
      approvals.push(input.signal_id);
      return {};
    },
  } as unknown as SparkzClient;
  const config = {
    capsuleSlug: "zoostr",
    apiBase: "https://example.test",
    adminToken: "x",
    autonomy: "propose",
    confidenceThreshold: 0.75,
    pollIntervalMs: 60_000,
    maxCastsPerTick: 1,
    dryRun: false,
    neynar: null,
    discordWebhook: "https://discord.example.test/webhook",
    ...over,
  } as Config;
  const deps: EngineDeps = { config, sparkz, farcaster: null, log: silent, proposed: new Set() };
  return { deps, approvals };
}

const drafted = (id: string): Signal => ({
  id,
  hearth_id: "h1",
  text: "t",
  why_it_matched: null,
  status: "drafted",
  drafts: [{ ...draft("d-" + id, goodText), signal_id: id }],
});

test("propose mode: two ticks over one signal send one proposal", async () => {
  const realFetch = globalThis.fetch;
  let posts = 0;
  globalThis.fetch = (async () => {
    posts += 1;
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  try {
    const { deps } = fakeDeps({}, [drafted("s1")]);
    const first = await runOnce(deps);
    const second = await runOnce(deps);
    assert.equal(first.proposed, 1);
    assert.equal(second.proposed, 0);
    assert.equal(second.skipped, 1);
    assert.equal(posts, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a signal that leaves drafted and comes back is proposed again", async () => {
  const signals = [drafted("s1")];
  const { deps } = fakeDeps({ discordWebhook: null }, signals);
  await runOnce(deps);
  signals.length = 0;
  await runOnce(deps);
  signals.push(drafted("s1"));
  assert.equal((await runOnce(deps)).proposed, 1);
});

test("auto mode publishes at most maxCastsPerTick per tick", async () => {
  const { deps, approvals } = fakeDeps(
    { autonomy: "auto", maxCastsPerTick: 2 },
    [drafted("s1"), drafted("s2"), drafted("s3")],
  );
  const r = await runOnce(deps);
  assert.equal(r.published, 2);
  assert.equal(r.skipped, 1);
  assert.deepEqual(approvals, ["s1", "s2"]);
});

test("a bad poll interval throws", () => {
  assert.throws(() => parsePollInterval("abc"), /AGENT_POLL_INTERVAL_MS/);
  assert.throws(() => parsePollInterval("500"), /AGENT_POLL_INTERVAL_MS/);
  assert.throws(() => parsePollInterval("NaN"), /AGENT_POLL_INTERVAL_MS/);
  assert.equal(parsePollInterval(undefined), 60_000);
  assert.equal(parsePollInterval("10000"), 10_000);
  assert.throws(
    () =>
      loadConfig({
        CAPSULE_SLUG: "z",
        SPARKZ_ADMIN_TOKEN: "t",
        AGENT_POLL_INTERVAL_MS: "fast",
      } as unknown as NodeJS.ProcessEnv),
    /AGENT_POLL_INTERVAL_MS/,
  );
});

test("propose mode: a failed Discord post is retried until one succeeds", async () => {
  const realFetch = globalThis.fetch;
  const realError = console.error;
  const failures: Array<() => Response> = [
    () => new Response(null, { status: 429 }),
    () => new Response(null, { status: 500 }),
    () => {
      throw new Error("network down");
    },
  ];
  let posts = 0;
  globalThis.fetch = (async () => {
    const fail = failures[posts];
    posts += 1;
    return fail ? fail() : new Response(null, { status: 204 });
  }) as typeof fetch;
  console.error = () => {};
  try {
    const { deps } = fakeDeps({}, [drafted("s1")]);
    for (let i = 0; i < failures.length; i += 1) {
      const r = await runOnce(deps);
      assert.equal(r.proposed, 0);
      assert.equal(r.skipped, 1);
    }
    assert.equal((await runOnce(deps)).proposed, 1);
    assert.equal((await runOnce(deps)).proposed, 0);
    assert.equal(posts, 4);
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
  }
});

test("propose mode: overlapping ticks do not post the same signal twice", async () => {
  const realFetch = globalThis.fetch;
  let posts = 0;
  globalThis.fetch = (async () => {
    posts += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  try {
    const { deps } = fakeDeps({}, [drafted("s1")]);
    await Promise.all([runOnce(deps), runOnce(deps)]);
    assert.equal(posts, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a poll interval too large for setInterval throws", () => {
  assert.equal(parsePollInterval("2147483647"), 2_147_483_647);
  assert.throws(() => parsePollInterval("2147483648"), /AGENT_POLL_INTERVAL_MS/);
  assert.throws(() => parsePollInterval("1e12"), /AGENT_POLL_INTERVAL_MS/);
});
