import { test } from "node:test";
import assert from "node:assert/strict";
import { groupRecentContributions, normalizeOperatorFilter, type FractalContribution } from "./fractal-latest";

const NOW = new Date("2026-12-07T12:00:00.000Z");
const record = (overrides: Partial<FractalContribution> = {}): FractalContribution => ({
  pr_number: 1,
  title: "A contribution",
  url: "https://github.com/zao/sparkz/pull/1",
  merged_at: "2026-12-07T10:00:00.000Z",
  operator: "Zaal",
  agent: null,
  hearth_id: null,
  closed_issue_numbers: [],
  bounty_url: null,
  bounty_status: null,
  non_code_work: null,
  ...overrides,
});

test("groups the last seven days by operator and collects distinct non-code work", () => {
  const grouped = groupRecentContributions([
    record({ pr_number: 2, non_code_work: "Social media" }),
    record({ pr_number: 3, operator: "zaal", non_code_work: "Social media" }),
    record({ pr_number: 4, operator: "Mina", merged_at: "2026-11-30T12:00:00.000Z" }),
    record({ pr_number: 5, operator: "Old", merged_at: "2026-11-30T11:59:59.999Z" }),
    record({ pr_number: 6, merged_at: "2026-12-07T12:00:00.001Z" }),
  ], NOW);

  assert.deepEqual(grouped.map((g) => [g.operator, g.pullRequests.length, g.nonCodeWork]), [
    ["Mina", 1, []],
    ["Zaal", 2, ["Social media"]],
  ]);
});

test("operator filter accepts a single value or repeated values using the first", () => {
  assert.equal(normalizeOperatorFilter("  Zaal  "), "Zaal");
  assert.equal(normalizeOperatorFilter(["Mina", "Zaal"]), "Mina");
  assert.equal(normalizeOperatorFilter(undefined), "");
  assert.equal(normalizeOperatorFilter("x".repeat(201)).length, 200);
});
