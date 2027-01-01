import { test } from "node:test";
import assert from "node:assert/strict";
import { httpsHref } from "./safe-href";
import { SEASON_1_PEOPLE, seasonPeople } from "./zabal-gamez-season-1";

test("only the ZABAL Gamez Hearth shows the Season 1 people", () => {
  assert.equal(seasonPeople("zabal-gamez"), SEASON_1_PEOPLE);
  assert.deepEqual(seasonPeople("zabal"), []);
});

test("nobody is listed twice and everyone has a name and a project", () => {
  assert.equal(new Set(SEASON_1_PEOPLE.map((p) => p.handle)).size, SEASON_1_PEOPLE.length);
  for (const p of SEASON_1_PEOPLE) assert.ok(p.name && p.project, p.handle);
});

test("one champion per track", () => {
  const champions = SEASON_1_PEOPLE.flatMap((p) => (p.champion ? [p.champion] : []));
  assert.deepEqual(champions.sort(), ["Artist", "Builder", "Creator"]);
});

test("every project link is https", () => {
  for (const p of SEASON_1_PEOPLE) if (p.href) assert.ok(httpsHref(p.href), p.handle);
});
