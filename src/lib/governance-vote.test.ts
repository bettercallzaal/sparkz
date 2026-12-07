import { test } from "node:test";
import assert from "node:assert/strict";
import { tally, DEFAULT_TURNOUT_FLOOR_OG, MAX_WEIGHT, type Ballot } from "@/lib/governance-vote";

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
  assert.deepEqual([t.ogTurnout, t.yes, t.no], [999, 999, 0]);
  assert.equal(t.floorMet, false);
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
  const pass = tally([b("a", "yes", 1001, 0), b("b", "no", 1000, 0)]);
  assert.deepEqual([pass.yes, pass.no, pass.outcome], [1001, 1000, "passed"]);
  const fail = tally([b("a", "yes", 1000, 0), b("b", "no", 1001, 0)]);
  assert.deepEqual([fail.yes, fail.no, fail.outcome], [1000, 1001, "failed"]);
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
  assert.deepEqual([t.ogTurnout, t.yes, t.no, t.ballots], [0, 0, 0, 0]);
});

test("an out-of-type ballot such as abstain is ignored: no turnout, no weight, no vote used", () => {
  const abstain = { voterId: "a", choice: "abstain", og: 5000, zor: 5000 } as unknown as Ballot;
  const t = tally([abstain, b("a", "yes", 1000, 0)]);
  assert.equal(t.invalidIgnored, 1);
  assert.equal(t.ogTurnout, 1000); // the abstain's 5,000 OG is not counted
  assert.deepEqual([t.yes, t.no, t.ballots], [1000, 0, 1]);
  const only = tally([abstain]);
  assert.deepEqual([only.ogTurnout, only.outcome], [0, "below_floor"]);
});

test("a negative floor throws; it used to let a zero-OG Yes vote with ZOR pass", () => {
  // Before the fix: turnout 0 >= -1 met the floor, and Yes (ZOR 50) beat No (0), so it passed.
  assert.throws(() => tally([b("a", "yes", 0, 50)], { floor: -1 }), RangeError);
  // The same ballot under a valid floor is below the floor.
  assert.equal(tally([b("a", "yes", 0, 50)]).outcome, "below_floor");
});

test("a weight above the cap is refused; 2**53 OG cannot be counted by rounding", () => {
  assert.throws(() => tally([b("a", "yes", 2 ** 53, 1), b("b", "no", 2 ** 53, 0)]), RangeError);
  assert.throws(() => tally([b("a", "yes", 0, MAX_WEIGHT + 1)]), RangeError);
});

test("exact counting: MAX_WEIGHT OG a side plus 0.0625 ZOR on Yes is a pass, not a rounded tie", () => {
  const t = tally([b("a", "yes", MAX_WEIGHT, 0.0625), b("b", "no", MAX_WEIGHT, 0)]);
  assert.equal(t.outcome, "passed");
  assert.equal(t.yes - t.no, 0.0625);
});

test("regression: default floor, MAX_WEIGHT OG each side, Yes has 0.0625 extra ZOR, Yes wins", () => {
  const t = tally([b("y", "yes", MAX_WEIGHT, 0.0625), b("n", "no", MAX_WEIGHT, 0)], { floor: DEFAULT_TURNOUT_FLOOR_OG });
  assert.equal(t.outcome, "passed");
  assert.ok(t.yes > t.no);
});

test("precision edge: a weight a double cannot hold in whole millionths is refused, not rounded", () => {
  assert.throws(() => tally([b("a", "yes", MAX_WEIGHT - 1e-7, 0)]), RangeError);
  assert.throws(() => tally([b("a", "yes", 0, 0.0000004)]), RangeError);
  assert.equal(tally([b("a", "yes", 1000, 0.000001), b("b", "no", 1000, 0)]).outcome, "passed");
});

test("many ballots at the cap still count exactly", () => {
  const votes = [1, 2, 3, 4, 5].map((i) => b(`v${i}`, "yes", MAX_WEIGHT, 0));
  votes.push(b("n", "no", MAX_WEIGHT * 5, 0) as Ballot);
  assert.throws(() => tally(votes), RangeError); // the No ballot itself is over the cap
  const t = tally([...votes.slice(0, 5), b("n1", "no", MAX_WEIGHT, 0), b("n2", "no", MAX_WEIGHT, 0), b("n3", "no", MAX_WEIGHT, 0), b("n4", "no", MAX_WEIGHT, 0), b("n5", "no", MAX_WEIGHT, 0.000001)]);
  assert.equal(t.outcome, "failed");
});

test("a floor of zero is allowed, and a zero-weight Yes still does not beat No", () => {
  assert.equal(tally([b("a", "yes", 0, 0)], { floor: 0 }).outcome, "tie");
});

test("fractional positive weights are allowed and summed", () => {
  const t = tally([b("a", "yes", 999.5, 0.25), b("b", "no", 0.5, 0)]);
  assert.equal(t.ogTurnout, 1000);
  assert.equal(t.yes, 999.75);
  assert.equal(t.no, 0.5);
  assert.equal(t.outcome, "passed");
});
