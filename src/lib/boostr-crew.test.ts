import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crewProfileHref, filterAndSortBoostrCrew } from "./boostr-crew";

const crew = [
  { fid: 3, username: "Zed", pfp: null, likes: 9 },
  { fid: 2, username: "amy", pfp: null, likes: 2 },
  { fid: 1, username: "Ben", pfp: null, likes: 5 },
];

test("crew sorting supports likes and names with deterministic tie breaks", () => {
  assert.deepEqual(filterAndSortBoostrCrew(crew, { sort: "likes" }).map((row) => row.username), ["Zed", "Ben", "amy"]);
  assert.deepEqual(filterAndSortBoostrCrew(crew, { sort: "name" }).map((row) => row.username), ["amy", "Ben", "Zed"]);
});

test("crew search is case-insensitive", () => {
  const rows = filterAndSortBoostrCrew(crew, { query: "BE" });
  assert.deepEqual(rows.map((row) => row.username), ["Ben"]);
});

test("the Hearth page does not pass backer ids to the client panel", () => {
  const page = readFileSync(new URL("../app/c/[slug]/page.tsx", import.meta.url), "utf8");
  const panel = page.match(/<BoostrPanel\b[\s\S]*?\/>/)?.[0];
  assert.ok(panel);
  assert.doesNotMatch(panel, /backerFids|backer_id/);
});

test("each crew member links to their Farcaster profile by fid, never by username", () => {
  assert.equal(crewProfileHref({ fid: 3 }), "https://farcaster.xyz/~/profiles/3");
  for (const fid of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) assert.equal(crewProfileHref({ fid }), null);
});

test("the crew list renders the profile link from crewProfileHref", () => {
  const panel = readFileSync(new URL("../app/_components/BoostrPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /crewProfileHref\(c\)/);
  assert.doesNotMatch(panel, /farcaster\.xyz\/\$\{c\.username\}/);
});
