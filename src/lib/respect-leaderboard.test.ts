import assert from "node:assert/strict";
import test from "node:test";
import { rankRespectLeaders, splitRespectLeaderboard } from "./respect-leaderboard";

test("orders by total and gives equal totals the same rank without reordering ties", () => {
  const ranked = rankRespectLeaders([
    { name: "@first", total: 4 },
    { name: "@second", total: 8 },
    { name: "@third", total: 8 },
    { name: "@fourth", total: 1 },
  ]);
  assert.deepEqual(ranked, [
    { rank: 1, name: "@second", total: 8 },
    { rank: 1, name: "@third", total: 8 },
    { rank: 3, name: "@first", total: 4 },
    { rank: 4, name: "@fourth", total: 1 },
  ]);
});

test("keeps people with zero totals", () => {
  assert.deepEqual(rankRespectLeaders([{ name: "@zero", total: 0 }]), [
    { rank: 1, name: "@zero", total: 0 },
  ]);
});

test("returns an empty list for no people", () => {
  assert.deepEqual(rankRespectLeaders([]), []);
});

test("supports a collapsed preview cap while retaining the full ranking", () => {
  const ranked = rankRespectLeaders(
    Array.from({ length: 7 }, (_, i) => ({ name: `@${i}`, total: 7 - i })),
  );
  const view = splitRespectLeaderboard(ranked, 5);
  assert.equal(view.preview.length, 5);
  assert.equal(view.remaining.length, 2);
  assert.equal(view.remaining[1]?.name, "@6");
});

test("loads and ranks balances from a fake OG source without returning wallet or backer ids", async () => {
  const { buildRespectLeaderboard } = await import("./respect-leaderboard");
  const people = [
    { name: "@low", wallet: "0x1111111111111111111111111111111111111111", backerId: "fid:11" },
    { name: "@high", wallet: "0x2222222222222222222222222222222222222222", backerId: "fid:22" },
  ];
  const result = await buildRespectLeaderboard(people, {
    read: async (wallet) => wallet === people[0]?.wallet ? 2 : 9,
  });
  assert.deepEqual(result.people, [
    { rank: 1, name: "@high", total: 9, status: "available" },
    { rank: 2, name: "@low", total: 2, status: "available" },
  ]);
  const renderedProps = JSON.stringify(result);
  assert.doesNotMatch(renderedProps, /0x[0-9a-f]{40}|fid:11|fid:22/i);
  assert.deepEqual(Object.keys(result.people[0] ?? {}).sort(), ["name", "rank", "status", "total"]);
});

test("a failed balance read is unavailable, not zero", async () => {
  const { buildRespectLeaderboard } = await import("./respect-leaderboard");
  const result = await buildRespectLeaderboard([
    { name: "@broken", wallet: "0x3333333333333333333333333333333333333333", backerId: "fid:33" },
    { name: "@known-zero", wallet: "0x4444444444444444444444444444444444444444", backerId: "fid:44" },
  ], {
    read: async (wallet) => {
      if (wallet.includes("3333")) throw new Error("RPC unavailable");
      return 0;
    },
  });
  assert.equal(result.people.find((person) => person.name === "@broken")?.status, "unavailable");
  assert.equal(result.people.find((person) => person.name === "@broken")?.total, null);
  assert.equal(result.people.find((person) => person.name === "@known-zero")?.total, 0);
  assert.equal(result.allUnavailable, false);
});

test("caps OG reads at 50 wallets per render", async () => {
  const { buildRespectLeaderboard, MAX_RESPECT_WALLETS } = await import("./respect-leaderboard");
  let calls = 0;
  const candidates = Array.from({ length: MAX_RESPECT_WALLETS + 3 }, (_, i) => ({
    name: `person ${i}`,
    wallet: `0x${String(i + 1).padStart(40, "0")}`,
    backerId: `fid:${i + 1}`,
  }));
  const result = await buildRespectLeaderboard(candidates, {
    read: async () => { calls += 1; return 1; },
  });
  assert.equal(calls, 50);
  assert.equal(result.people.length, 50);
  assert.equal(result.notCheckedCount, 3);
});

test("counts people without a known wallet and reports when every OG read fails", async () => {
  const { buildRespectLeaderboard } = await import("./respect-leaderboard");
  const result = await buildRespectLeaderboard([
    { name: "@walleted", wallet: "0x5555555555555555555555555555555555555555", backerId: "fid:55" },
    { name: "@no-wallet", wallet: null, backerId: "fid:56" },
  ], { read: async () => { throw new Error("RPC unavailable"); } });
  assert.equal(result.noWalletCount, 1);
  assert.equal(result.allUnavailable, true);
  assert.equal(result.people[0]?.total, null);
});
