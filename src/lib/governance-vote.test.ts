import { test } from "node:test";
import assert from "node:assert/strict";
import { tally, DEFAULT_TURNOUT_FLOOR_OG, type Ballot } from "@/lib/governance-vote";

const b = (voterId: string, choice: "yes" | "no", og: number, zor: number): Ballot => ({ voterId, choice, og, zor });

test("default floor is 1,000 OG", () => {
  assert.equal(DEFAULT_TURNOUT_FLOOR_OG, 1000);
});

test("turnout counts OG only; Yes and No count OG plus ZOR", () => {
  const t = tally([b("a", "yes", 600, 5000), b("b", "no", 400, 100)]);
  assert.equal(t.ogTurnout, 1000); // ZOR never raises turnout
  assert.equal(t.yes, 5600);
  assert.equal(t.no, 500);
  assert.equal(t.floorMet, true);
  assert.equal(t.outcome, "passed");
});

test("huge ZOR cannot meet the floor by itself", () => {
  const t = tally([b("a", "yes", 10, 1_000_000)]);
  assert.equal(t.ogTurnout, 10);
  assert.equal(t.floorMet, false);
  assert.equal(t.outcome, "below_floor");
});

test("a vote below the floor does not pass even when Yes wins", () => {
  const t = tally([b("a", "yes", 999, 0)]);
  assert.equal(t.floorMet, false);
  assert.equal(t.yes > t.no, true);
  assert.equal(t.outcome, "below_floor");
});

test("exactly at the floor is met", () => {
  const t = tally([b("a", "yes", 1000, 0)]);
  assert.equal(t.floorMet, true);
  assert.equal(t.outcome, "passed");
});

test("a tie does not pass: Yes must beat No", () => {
  const t = tally([b("a", "yes", 700, 300), b("b", "no", 600, 400)]);
  assert.equal(t.yes, 1000);
  assert.equal(t.no, 1000);
  assert.equal(t.floorMet, true);
  assert.equal(t.outcome, "tie");
});

test("Yes beating No by one passes; No beating Yes fails", () => {
  assert.equal(tally([b("a", "yes", 1001, 0), b("b", "no", 1000, 0)]).outcome, "passed");
  assert.equal(tally([b("a", "yes", 1000, 0), b("b", "no", 1001, 0)]).outcome, "failed");
});

test("turnout counts No voters too", () => {
  const t = tally([b("a", "no", 1000, 0)]);
  assert.equal(t.ogTurnout, 1000);
  assert.equal(t.outcome, "failed");
});

test("one vote per person: the first stands", () => {
  const t = tally([b("a", "no", 1000, 0), b("a", "yes", 1000, 0), b("b", "yes", 500, 0)]);
  assert.equal(t.ballots, 2);
  assert.equal(t.duplicatesIgnored, 1);
  assert.equal(t.no, 1000);
  assert.equal(t.yes, 500);
  assert.equal(t.ogTurnout, 1500);
});

test("bad weights count as zero", () => {
  const t = tally([b("a", "yes", -50, Number.NaN), b("b", "yes", 1000, Infinity)]);
  assert.equal(t.yes, 1000);
  assert.equal(t.ogTurnout, 1000);
});

test("the veto wins over a passing vote", () => {
  assert.equal(tally([b("a", "yes", 5000, 0)], { vetoed: true }).outcome, "vetoed");
});

test("the floor is a parameter", () => {
  const t = tally([b("a", "yes", 200, 0)], { floor: 100 });
  assert.equal(t.outcome, "passed");
});

test("no ballots: below the floor", () => {
  const t = tally([]);
  assert.equal(t.outcome, "below_floor");
  assert.equal(t.ogTurnout, 0);
});
