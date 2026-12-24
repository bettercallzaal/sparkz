import { test } from "node:test";
import assert from "node:assert/strict";
import {
  field,
  hearthForRepo,
  linkedWalletForGithubUser,
  parseRepo,
  toRecord,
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

test("record carries stable GitHub id only for private account lookup and flags missing fields", () => {
  const row = toRecord("org/repo", pr);
  assert.equal(row.githubUserId, "1234");
  assert.equal(row.operator, "Zaal");
  assert.equal(row.provenance_missing, false);
  assert.equal(row.walletLookupGithubId, null); // operator label is not the author login
  const partial = toRecord("org/repo", { ...pr, body: "Operator:\nContribution type: ai" });
  assert.equal(partial.operator, "bettercallzaal");
  assert.equal(partial.provenance_missing, true);
  assert.equal(partial.walletLookupGithubId, "1234");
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
  assert.equal(toRecord("org/repo", pr).operatorIsAuthor, false);
  assert.equal(toRecord("org/repo", { ...pr, body: "Operator: BetterCallZaal" }).operatorIsAuthor, true);
  assert.equal(toRecord("org/repo", { ...pr, body: "Agent: x" }).operatorIsAuthor, true);
  const paid = toRecord("org/repo", { ...pr, body: "Bounty link: https://poidh.xyz/bounty/1\nBounty status: paid" });
  assert.equal(paid.bounty_status, "unfunded");
  assert.equal(toRecord("org/repo", { ...pr, body: "Bounty status: paid" }).bounty_status, null);
});
