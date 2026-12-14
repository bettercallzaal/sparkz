import { test } from "node:test";
import assert from "node:assert/strict";
import {
  field,
  canonicalRepoKey,
  hearthForRepo,
  linkedWalletForGithubUser,
  parseRepo,
  toRecord,
  upsertAgent,
  upsertContribution,
  uniqueHearthId,
  uniqueLinkedWallet,
} from "./backfill.mjs";

const pr = {
  number: 7,
  title: "Add a contribution",
  html_url: "https://github.com/org/repo/pull/7",
  merged_at: "2026-12-01T12:00:00Z",
  body: "Operator: Zaal\nContribution type: ai\nAgent: none\nIssue closed: #42",
  user: { id: 1234, login: "bettercallzaal" },
};

test("field parsing stays on one line and blank values stay null", () => {
  assert.equal(field("Bounty link: https://example.test\nPayout wallet:\n## Verify", "Bounty link"), "https://example.test");
  assert.equal(field("Operator:   \nContribution type: ai", "Operator"), null);
});

test("record carries public immutable repository identity and GitHub id only for private account lookup", () => {
  const row = toRecord("org/repo", pr, 4321);
  assert.equal(row.repo_id, 4321);
  assert.equal(row.repo_visibility, "public");
  assert.equal(row.githubUserId, "1234");
  assert.equal(row.operator, "Zaal");
  assert.equal(row.provenance_missing, false);
  assert.equal(row.walletLookupGithubId, null); // operator label is not the author login
  const partial = toRecord("org/repo", { ...pr, body: "Operator:\nContribution type: ai" }, 4321);
  assert.equal(partial.operator, "bettercallzaal");
  assert.equal(partial.provenance_missing, true);
  assert.equal(partial.walletLookupGithubId, "1234");
});

test("repository keys use the immutable GitHub id", () => {
  assert.equal(canonicalRepoKey(4321), "github-repo:4321");
  assert.throws(() => canonicalRepoKey(0));
});

test("backfill re-keys legacy rows and writes public repository fields without duplicate card rows", async () => {
  const statements: { query: string; values: unknown[] }[] = [];
  const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    statements.push({ query: strings.join("?"), values });
    return [];
  };
  await upsertContribution(sql, toRecord("org/repo", pr, 4321), "hearth-1");
  assert.equal(statements.length, 3);
  assert.match(statements[0].query, /UPDATE contribution_records AS legacy[\s\S]*NOT EXISTS/);
  assert.deepEqual(statements[0].values, ["github-repo:4321", 4321, "hearth-1", "org/repo", 7, "github-repo:4321", 7]);
  assert.match(statements[1].query, /repo_id, repo_visibility/);
  assert.match(statements[1].query, /operator_is_author/);
  assert.match(statements[1].query, /ON CONFLICT \(repo, pr_number\)/);
  assert.deepEqual(statements[1].values.slice(0, 3), ["github-repo:4321", 4321, 7]);
  assert.match(statements[2].query, /SET repo_visibility = NULL[\s\S]*EXISTS/);
});

test("agent backfill upsert targets the 0033 operator/name key", async () => {
  let query = "";
  let values: unknown[] = [];
  const sql = async (strings: TemplateStringsArray, ...params: unknown[]) => {
    query = strings.join("?");
    values = params;
    return [];
  };
  await upsertAgent(sql, { agent: "Claude Code", operator: "Zaal" }, "0x1234");
  assert.match(query, /ON CONFLICT \(operator, name\)/);
  assert.deepEqual(values, ["Claude Code", "Zaal", "0x1234"]);
});

test("repo mapping requires one exact owner and repository", () => {
  assert.deepEqual(parseRepo("Org/repo"), { owner: "Org", name: "repo" });
  assert.equal(parseRepo("org/repo/extra"), null);
  assert.equal(uniqueHearthId([{ id: "hearth-1" }]), "hearth-1");
  assert.equal(uniqueHearthId([]), null);
  assert.equal(uniqueHearthId([{ id: "a" }, { id: "b" }]), null);
});

test("wallet lookup accepts only one valid linked wallet and never returns an ambiguous match", async () => {
  const wallet = `0x${"ab".repeat(20)}`;
  assert.equal(uniqueLinkedWallet([{ subject: wallet }]), wallet);
  assert.equal(uniqueLinkedWallet([{ subject: "not-a-wallet" }]), null);
  assert.equal(uniqueLinkedWallet([{ subject: wallet }, { subject: `0x${"cd".repeat(20)}` }]), null);
  let queried = false;
  const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    queried = true;
    assert.match(strings.join("?"), /account_identities/);
    assert.deepEqual(values, ["1234"]);
    return [{ subject: wallet }];
  };
  assert.equal(await linkedWalletForGithubUser(sql, "1234"), wallet);
  assert.equal(queried, true);
  assert.equal(await linkedWalletForGithubUser(sql, "bad-id"), null);
});

test("Hearth lookup uses the source mapping and refuses ambiguous records", async () => {
  let queryValues: unknown[] = [];
  const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    assert.match(strings.join("?"), /repo_owner/);
    queryValues = values;
    return [{ id: "hearth-1", slug: "sparkz" }];
  };
  assert.equal(await hearthForRepo(sql, "BetterCallZaal/Sparkz"), "hearth-1");
  assert.deepEqual(queryValues, ["BetterCallZaal", "Sparkz"]);
  const two = async () => [{ id: "one", slug: "sparkz" }, { id: "two", slug: "sparkz" }];
  assert.equal(await hearthForRepo(two, "bettercallzaal/sparkz"), null);
  // Not configured in source: no lookup, no link, however the database is set up.
  let queried = false;
  const counting = async () => { queried = true; return [{ id: "hearth-1", slug: "other" }]; };
  assert.equal(await hearthForRepo(counting, "org/repo"), null);
  assert.equal(queried, false);
  // Database slug disagrees with the source mapping: no link.
  const mismatch = async () => [{ id: "hearth-1", slug: "not-sparkz" }];
  assert.equal(await hearthForRepo(mismatch, "bettercallzaal/sparkz"), null);
});

test("operator binds an agent only when it names the PR author, and bounty status is never read from the body", () => {
  assert.equal(toRecord("org/repo", pr, 4321).operatorIsAuthor, false);
  assert.equal(toRecord("org/repo", { ...pr, body: "Operator: BetterCallZaal" }, 4321).operatorIsAuthor, true);
  assert.equal(toRecord("org/repo", { ...pr, body: "Agent: x" }, 4321).operatorIsAuthor, true);
  const paid = toRecord("org/repo", { ...pr, body: "Bounty link: https://poidh.xyz/bounty/1\nBounty status: paid" }, 4321);
  assert.equal(paid.bounty_status, "unfunded");
  assert.equal(toRecord("org/repo", { ...pr, body: "Bounty status: paid" }, 4321).bounty_status, null);
});
