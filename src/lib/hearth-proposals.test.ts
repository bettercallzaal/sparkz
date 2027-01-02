import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { VOTE_MS, canPropose, closesAt, isDue, officialStanding, proposalLabel, publicVoterCode, receiptSecret, resultOf, resultWords, timeLeft, voteRecordedWords } from "./hearth-proposals";
import { OG_TOKEN, WeightUnavailableError, ZorNotConfiguredError, zorConfig, ogCallData, optimismWeightSource, unitsToNumber, zorCallData } from "./governance-weight";

const W = "0x1234567890abcdef1234567890abcdef12345678";
const ZOR = "0x9999999999999999999999999999999999999999"; // test value, not a real contract
const NOW = new Date("2026-12-07T12:00:00Z");

test("who can propose: an admin, or any holder of OG or ZOR", () => {
  assert.equal(canPropose({ admin: true, og: 0, zor: 0 }), true);
  assert.equal(canPropose({ admin: false, og: 0.5, zor: 0 }), true);
  assert.equal(canPropose({ admin: false, og: 0, zor: 3 }), true);
  assert.equal(canPropose({ admin: false, og: 0, zor: 0 }), false);
});

test("the vote runs exactly 7 days and is due only once voting is open and the time is up", () => {
  assert.equal(closesAt(NOW).getTime() - NOW.getTime(), 7 * 24 * 3600 * 1000);
  assert.equal(VOTE_MS, 604_800_000);
  const p = { status: "voting" as const, closes_at: closesAt(NOW).toISOString() };
  assert.equal(isDue(p, NOW), false);
  assert.equal(isDue(p, new Date(NOW.getTime() + VOTE_MS)), true);
  assert.equal(isDue({ status: "proposed", closes_at: null }, NOW), false);
  assert.equal(isDue({ status: "passed", closes_at: p.closes_at }, new Date(NOW.getTime() + VOTE_MS * 2)), false);
});

test("time left is plain words", () => {
  const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
  const h = 3_600_000;
  assert.equal(timeLeft(at(3 * 24 * h + 4 * h + 5), NOW), "3 days 4 hours left");
  assert.equal(timeLeft(at(24 * h + 10), NOW), "1 day left");
  assert.equal(timeLeft(at(5 * h + 10), NOW), "5 hours left");
  assert.equal(timeLeft(at(10 * 60_000), NOW), "less than an hour left");
  assert.equal(timeLeft(at(-1), NOW), "Voting has closed");
  assert.equal(timeLeft(null, NOW), "");
});

test("labels and result words use counts, never a percentage", () => {
  assert.equal(proposalLabel("not_passed"), "Not passed");
  const r = resultOf([{ voter_id: "fid:1", choice: "yes", og: "1500", zor: 10 }, { voter_id: "fid:2", choice: "no", og: 100, zor: 0 }], 1000);
  assert.equal(r.outcome, "passed");
  assert.equal(r.yes, 1510);
  assert.equal(r.ogTurnout, 1600);
  const words = resultWords(r);
  assert.ok(!words.includes("%"));
  assert.match(words, /Yes 1,510, No 100/);
});

const SECRET = "test-only-receipt-secret-0123456789"; // throwaway
const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";

test("ballot code: the same voter gets the same code, others and other proposals differ", () => {
  const c = publicVoterCode("fid:19640", P1, SECRET);
  assert.equal(c, publicVoterCode("fid:19640", P1, SECRET));
  assert.notEqual(c, publicVoterCode("fid:19641", P1, SECRET));
  assert.notEqual(c, publicVoterCode("fid:19640", P2, SECRET));
  assert.match(c as string, /^[0-9a-f]{10}$/);
});

test("ballot code cannot be enumerated without the secret: a plain hash guess or another secret never matches", () => {
  const c = publicVoterCode("fid:19640", P1, SECRET);
  assert.notEqual(c, createHash("sha256").update("sparkz-hearth-vote:fid:19640").digest("hex").slice(0, 10));
  assert.notEqual(c, createHash("sha256").update(`sparkz-hearth-vote:${P1}:fid:19640`).digest("hex").slice(0, 10));
  assert.notEqual(c, publicVoterCode("fid:19640", P1, "another-secret-0123456789abcdef"));
});

test("with no secret set (or a short one) there is no code at all", () => {
  assert.equal(receiptSecret({}), null);
  assert.equal(receiptSecret({ SPARKZ_VOTE_RECEIPT_SECRET: "short" }), null);
  assert.equal(receiptSecret({ SPARKZ_VOTE_RECEIPT_SECRET: SECRET }), SECRET);
  assert.equal(publicVoterCode("fid:19640", P1, null), null);
});

test("after a vote the voter is told what happened, with the code only when it is a real one", () => {
  const withCode = voteRecordedWords("yes", "0123456789");
  assert.equal(withCode.code, "0123456789");
  assert.match(withCode.text, /^Vote recorded\. You voted Yes\./);
  assert.match(withCode.text, /Keep your ballot code/);
  // No secret on the server: the vote still counts, and the voter is told so instead of nothing.
  const none = voteRecordedWords("no", null);
  assert.equal(none.code, null);
  assert.match(none.text, /^Vote recorded\. You voted No\./);
  assert.match(none.text, /not switched on yet/);
  // Anything that is not a 10 character hex code is never shown as a code.
  for (const bad of ["", "short", "0123456789ab", "<b>0123456</b>", 12345, undefined, {}]) {
    assert.equal(voteRecordedWords("yes", bad).code, null);
  }
  assert.equal(voteRecordedWords("maybe", "0123456789").text.includes("You voted"), false);
});

test("weight call data is balanceOf(address) and balanceOf(address,id)", () => {
  assert.equal(ogCallData(W), "0x70a08231" + "0".repeat(24) + W.slice(2));
  assert.equal(zorCallData(W, 0n), "0x00fdd58e" + "0".repeat(24) + W.slice(2) + "0".repeat(64));
  assert.equal(unitsToNumber(1_500_000_000_000_000_000n, 18), 1.5);
  assert.equal(unitsToNumber(0n, 18), 0);
});

test("the real source reads only with eth_call, to the OG and ZOR contracts, and converts units", async () => {
  const seen: { method: string; to: string }[] = [];
  const f = (async (_u: unknown, init: { body: string }) => {
    const b = JSON.parse(init.body);
    seen.push({ method: b.method, to: b.params[0].to });
    const raw = b.params[0].to === OG_TOKEN ? 2_500_000_000_000_000_000_000n : 7n;
    return { ok: true, json: async () => ({ result: "0x" + raw.toString(16) }) };
  }) as unknown as typeof fetch;
  const w = await optimismWeightSource({ fetchImpl: f, rpcUrl: "http://rpc.test", zor: { contract: ZOR, tokenId: 0n } }).read(W);
  assert.deepEqual(w, { og: 2500, zor: 7 });
  assert.ok(seen.every((s) => s.method === "eth_call"));
  assert.deepEqual(seen.map((s) => s.to).sort(), [OG_TOKEN, ZOR].sort());
});

test("a failed read throws, it is never a zero weight", async () => {
  const bad = (async () => ({ ok: true, json: async () => ({ error: { code: 3 } }) })) as unknown as typeof fetch;
  await assert.rejects(optimismWeightSource({ fetchImpl: bad, zor: { contract: ZOR, tokenId: 0n } }).read(W), WeightUnavailableError);
  const down = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
  await assert.rejects(optimismWeightSource({ fetchImpl: down, zor: { contract: ZOR, tokenId: 0n } }).read(W), WeightUnavailableError);
  await assert.rejects(optimismWeightSource({ fetchImpl: bad, zor: { contract: ZOR, tokenId: 0n } }).read("not-a-wallet"), WeightUnavailableError);
});

test("ZOR config defaults publicly, permits field overrides, and rejects malformed overrides", async () => {
  assert.deepEqual(zorConfig({}), { contract: "0x9885CCeEf7E8371Bf8d6f2413723D25917E7445c", tokenId: 0n });
  assert.deepEqual(zorConfig({ SPARKZ_ZOR_CONTRACT: ZOR }), { contract: ZOR, tokenId: 0n });
  assert.deepEqual(zorConfig({ SPARKZ_ZOR_TOKEN_ID: "8" }), { contract: "0x9885CCeEf7E8371Bf8d6f2413723D25917E7445c", tokenId: 8n });
  assert.equal(zorConfig({ SPARKZ_ZOR_TOKEN_ID: "not-an-id" }), null);
  assert.equal(zorConfig({ SPARKZ_ZOR_CONTRACT: "0x12", SPARKZ_ZOR_TOKEN_ID: "0" }), null);
  assert.deepEqual(zorConfig({ SPARKZ_ZOR_CONTRACT: ZOR, SPARKZ_ZOR_TOKEN_ID: "0" }), { contract: ZOR, tokenId: 0n });
  let calls = 0;
  const f = (async () => { calls++; return { ok: true, json: async () => ({ result: "0x1" }) }; }) as unknown as typeof fetch;
  await assert.rejects(optimismWeightSource({ fetchImpl: f, zor: null }).read(W), ZorNotConfiguredError);
  assert.equal(calls, 0); // no OG-only half answer either
  assert.match(new ZorNotConfiguredError().message, /ZOR weight source not configured/);
});

test("a Hearth is Official only while its last finished vote is a pass", () => {
  const v = (status: "proposed" | "voting" | "passed" | "not_passed" | "vetoed", day: number) => ({ status, created_at: `2026-12-0${day}T00:00:00Z` });
  assert.equal(officialStanding([]), "Unofficial");
  assert.equal(officialStanding([v("voting", 1)]), "Unofficial");
  assert.equal(officialStanding([v("passed", 1)]), "Official");
  assert.equal(officialStanding([v("voting", 2), v("passed", 1)]), "Official");
  assert.equal(officialStanding([v("passed", 1), v("not_passed", 2)]), "Unofficial");
  assert.equal(officialStanding([v("vetoed", 2), v("passed", 1)]), "Unofficial");
  assert.equal(officialStanding(null), null);
});
