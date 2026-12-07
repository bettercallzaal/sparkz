import { test } from "node:test";
import assert from "node:assert/strict";
import { filterAndSortBoostrCrew } from "./boostr-crew";

const crew = [
  { fid: 3, username: "Zed", pfp: null, likes: 9 },
  { fid: 2, username: "amy", pfp: null, likes: 2 },
  { fid: 1, username: "Ben", pfp: null, likes: 5 },
];

test("crew sorting supports likes and names with deterministic tie breaks", () => {
  assert.deepEqual(filterAndSortBoostrCrew(crew, { sort: "likes" }).map((row) => row.username), ["Zed", "Ben", "amy"]);
  assert.deepEqual(filterAndSortBoostrCrew(crew, { sort: "name" }).map((row) => row.username), ["amy", "Ben", "Zed"]);
});

test("crew search is case-insensitive and backer filter uses loaded FID identities", () => {
  const rows = filterAndSortBoostrCrew(crew, { query: "BE", backerFids: new Set(["1"]), backer: "yes" });
  assert.deepEqual(rows.map((row) => row.username), ["Ben"]);
  assert.deepEqual(filterAndSortBoostrCrew(crew, { backerFids: new Set(["1"]), backer: "no" }).map((row) => row.username), ["Zed", "amy"]);
});
