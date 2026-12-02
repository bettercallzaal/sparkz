import { test } from "node:test";
import assert from "node:assert/strict";
import { displayOperatorName, groupRecentContributions, isRepositoryContributionRevoked, normalizeOperatorFilter, type FractalContribution } from "./fractal-latest";

const NOW = new Date("2026-12-07T12:00:00.000Z");

test("revocation hides ID-backed rows and matching legacy name-only rows", () => {
  const revoked = [{ repo_id: 123, repo: "owner/current-name" }];
  assert.equal(isRepositoryContributionRevoked({ repo_id: 123, repo: "owner/old-name" }, revoked), true);
  assert.equal(isRepositoryContributionRevoked({ repo_id: 456, repo: "owner/current-name" }, revoked), false);
  assert.equal(isRepositoryContributionRevoked({ repo_id: null, repo: "owner/current-name" }, revoked), true);
  assert.equal(isRepositoryContributionRevoked({ repo_id: null, repo: "owner/other" }, revoked), false);
});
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

test("public records use display names and never render EVM wallet addresses as names", () => {
  const wallet = "0x1234567890abcdef1234567890abcdef12345678";
  assert.equal(displayOperatorName(wallet), null);
  assert.equal(displayOperatorName(`Mina ${wallet}`), "Mina");
  assert.equal(normalizeOperatorFilter(wallet), "");

  const grouped = groupRecentContributions([
    record({
      operator: `Zaal ${wallet}`,
      agent: wallet,
      title: `Ships feature ${wallet}`,
      url: `https://github.com/zao/sparkz/pull/1?operator=${wallet}`,
      bounty_url: `https://poidh.xyz/bounty/${wallet}`,
      non_code_work: `Shared ${wallet}`,
    }),
    record({ pr_number: 2, operator: wallet }),
  ], NOW);
  const output = JSON.stringify(grouped);
  assert.equal(output.includes(wallet), false);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].operator, "Zaal");
  assert.equal(grouped[0].pullRequests[0].agent, null);
  assert.equal(grouped[0].pullRequests[0].title, "Ships feature");
  assert.equal(grouped[0].pullRequests[0].url, "");
  assert.equal(grouped[0].pullRequests[0].bounty_url, null);
});
