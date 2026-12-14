import assert from "node:assert/strict";
import test from "node:test";
import { buildRespectLeaderboard, MAX_RESPECT_ADDRESSES_PER_PERSON, MAX_RESPECT_PEOPLE, rankRespectLeaders, splitRespectLeaderboard } from "./respect-leaderboard";

const addr = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;

test("orders by total and gives equal totals the same rank without reordering ties", () => {
  assert.deepEqual(rankRespectLeaders([
    { name: "first", total: 4 },
    { name: "second", total: 8 },
    { name: "third", total: 8 },
    { name: "fourth", total: 1 },
  ]), [
    { rank: 1, name: "second", total: 8 },
    { rank: 1, name: "third", total: 8 },
    { rank: 3, name: "first", total: 4 },
    { rank: 4, name: "fourth", total: 1 },
  ]);
});

test("keeps people with zero totals", () => {
  assert.deepEqual(rankRespectLeaders([{ name: "zero", total: 0 }]), [{ rank: 1, name: "zero", total: 0 }]);
});

test("returns an empty list for no people", () => {
  assert.deepEqual(rankRespectLeaders([]), []);
});

test("supports a collapsed preview cap while retaining the full ranking", () => {
  const ranked = rankRespectLeaders(Array.from({ length: 7 }, (_, i) => ({ name: `person ${i}`, total: 7 - i })));
  const view = splitRespectLeaderboard(ranked, 5);
  assert.equal(view.preview.length, 5);
  assert.equal(view.remaining.length, 2);
  assert.equal(view.remaining[1]?.name, "person 6");
});

test("sums multiple verified addresses per person and ranks by OG balance", async () => {
  const calls: string[] = [];
  const result = await buildRespectLeaderboard([
    { name: "@lower", fid: 1, addresses: [addr(1), addr(2)] },
    { name: "@higher", fid: 2, addresses: [addr(3)] },
  ], {
    read: async (wallet) => {
      calls.push(wallet);
      return { og: wallet === addr(1) ? 2 : wallet === addr(2) ? 3 : 9, zor: 1 };
    },
  }, { includeZor: true });
  assert.equal(calls.length, 3);
  assert.deepEqual(result.people, [
    { name: "@higher", ogTotal: 9, zorTotal: 1, rank: 1, status: "available" },
    { name: "@lower", ogTotal: 5, zorTotal: 2, rank: 2, status: "available" },
  ]);
});

test("people without verified addresses are counted without being listed", async () => {
  const result = await buildRespectLeaderboard([
    { name: "@verified", fid: 1, addresses: [addr(1)] },
    { name: "@none", fid: 2, addresses: [] },
  ], { read: async () => ({ og: 4 }) }, { includeZor: false });
  assert.equal(result.noAddressCount, 1);
  assert.deepEqual(result.people.map((person) => person.name), ["@verified"]);
});

test("a failed address read is unavailable, not zero", async () => {
  const result = await buildRespectLeaderboard([
    { name: "@broken", fid: 1, addresses: [addr(1)] },
    { name: "@zero", fid: 2, addresses: [addr(2)] },
  ], {
    read: async (wallet) => {
      if (wallet === addr(1)) throw new Error("RPC unavailable");
      return { og: 0 };
    },
  }, { includeZor: false });
  assert.equal(result.people.find((person) => person.name === "@broken")?.status, "unavailable");
  assert.equal(result.people.find((person) => person.name === "@broken")?.ogTotal, null);
  assert.equal(result.people.find((person) => person.name === "@zero")?.ogTotal, 0);
  assert.equal(result.allUnavailable, false);
});

test("caps at 50 people and three addresses per person", async () => {
  let calls = 0;
  const candidates = Array.from({ length: MAX_RESPECT_PEOPLE + 2 }, (_, i) => ({
    name: `person ${i}`, fid: i + 1,
    addresses: Array.from({ length: MAX_RESPECT_ADDRESSES_PER_PERSON + 1 }, (_, j) => addr(i * 10 + j + 1)),
  }));
  const result = await buildRespectLeaderboard(candidates, {
    read: async () => { calls += 1; return { og: 1 }; },
  }, { includeZor: false });
  assert.equal(result.people.length, MAX_RESPECT_PEOPLE);
  assert.equal(calls, MAX_RESPECT_PEOPLE * MAX_RESPECT_ADDRESSES_PER_PERSON);
  assert.equal(result.notCheckedCount, 2);
});

test("the safe output contains names and totals, never an address or FID", async () => {
  const wallet = addr(99);
  const result = await buildRespectLeaderboard([
    { name: "@public-name", fid: 991234, addresses: [wallet] },
  ], { read: async () => ({ og: 12 }) }, { includeZor: false });
  const output = JSON.stringify(result);
  assert.doesNotMatch(output, /0x[0-9a-f]{40}|991234/i);
  assert.deepEqual(Object.keys(result.people[0] ?? {}).sort(), ["name", "ogTotal", "rank", "status"]);
});

test("includes ZOR only when configured by the caller", async () => {
  const candidate = [{ name: "@member", fid: 1, addresses: [addr(1)] }];
  const withZor = await buildRespectLeaderboard(candidate, {
    read: async () => ({ og: 4, zor: 3 }),
  }, { includeZor: true });
  const ogOnly = await buildRespectLeaderboard(candidate, {
    read: async () => ({ og: 4 }),
  }, { includeZor: false });
  assert.equal(withZor.people[0]?.zorTotal, 3);
  assert.equal(ogOnly.people[0]?.ogTotal, 4);
  assert.equal("zorTotal" in (ogOnly.people[0] ?? {}), false);
});
