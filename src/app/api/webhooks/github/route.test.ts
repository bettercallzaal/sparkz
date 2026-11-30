import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { POST, operatorFromBody } from "./route";

const SECRET = "test-webhook-secret";
const savedSecret = process.env.GITHUB_WEBHOOK_SECRET;
let records: Record<string, unknown>[];
let agents: Record<string, unknown>[];
let upsertAttempts = 0;
let agentUpsertError = false;
let deleteAttempts: { table: string; column: string; value: unknown }[];

function installDb() {
  const from = (table: string) => ({
    delete: () => ({
      eq: (column: string, value: unknown) => {
        deleteAttempts.push({ table, column, value });
        records = records.filter((r) => !(table === "contribution_records" && column === "repo" && r.repo === value));
        return Promise.resolve({ data: null, error: null });
      },
    }),
    upsert: (row: Record<string, unknown>, options: { onConflict?: string }) => {
      upsertAttempts++;
      if (table === "contribution_records") {
        assert.equal(options.onConflict, "repo,pr_number");
        const index = records.findIndex((r) => r.repo === row.repo && r.pr_number === row.pr_number);
        if (index < 0) records.push(row);
        else records[index] = { ...records[index], ...row };
      } else {
        assert.equal(table, "agents");
        assert.equal(options.onConflict, "name,operator");
        if (agentUpsertError) return Promise.resolve({ data: null, error: new Error("missing composite constraint") });
        const index = agents.findIndex((r) => r.name === row.name && r.operator === row.operator);
        if (index < 0) agents.push(row);
        else agents[index] = { ...agents[index], ...row };
      }
      return Promise.resolve({ data: null, error: null });
    },
  });
  setServiceClientForTests({ from });
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    action: "closed",
    repository: { full_name: "bettercallzaal/sparkz", visibility: "public" },
    pull_request: {
      number: 12,
      title: "Add a thing",
      html_url: "https://github.com/bettercallzaal/sparkz/pull/12",
      merged_at: "2026-11-30T17:00:00Z",
      body: "Operator: Zaal\nContribution type: ai\nAgent: Claude Code\nIssue closed: #45\nBounty link: https://poidh.xyz/bounty/1",
      user: { login: "codex-bot" },
      head: { repo: { full_name: "bettercallzaal/sparkz" } },
    },
    ...overrides,
  };
}

function request(body: unknown, options: { signature?: string; event?: string } = {}) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const signature = options.signature ?? `sha256=${createHmac("sha256", SECRET).update(raw).digest("hex")}`;
  return new NextRequest("https://trysparkz.com/api/webhooks/github", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-hub-signature-256": signature,
      "x-github-event": options.event ?? "pull_request",
      "x-github-delivery": "delivery-test-001",
    },
    body: raw,
  });
}

beforeEach(() => {
  process.env.GITHUB_WEBHOOK_SECRET = SECRET;
  records = [];
  agents = [];
  upsertAttempts = 0;
  agentUpsertError = false;
  deleteAttempts = [];
  installDb();
});

afterEach(() => {
  setServiceClientForTests(null);
  if (savedSecret === undefined) delete process.env.GITHUB_WEBHOOK_SECRET;
  else process.env.GITHUB_WEBHOOK_SECRET = savedSecret;
});

test("bad signature is rejected with 401", async () => {
  const response = await POST(request(payload(), { signature: "sha256=" + "0".repeat(64) }));
  assert.equal(response.status, 401);
  assert.equal(records.length, 0);
});

test("non-merged closed pull request is ignored", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.merged_at = null;
  const response = await POST(request(value));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, ignored: true });
  assert.equal(records.length, 0);
});

test("merged delivery upserts the contribution record and redelivery remains one record", async () => {
  const req = request(payload());
  const first = await POST(req);
  const second = await POST(request(payload()));
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(records.length, 1);
  assert.equal(upsertAttempts, 4); // record and agent each upsert on both deliveries
  assert.equal(records[0].repo, "bettercallzaal/sparkz");
  assert.equal(records[0].repo_visibility, "public");
  assert.equal(records[0].pr_number, 12);
  assert.equal(records[0].operator, "Zaal");
  assert.deepEqual(records[0].closed_issue_numbers, [45]);
  assert.equal(records[0].bounty_status, "unfunded");
  assert.equal(records[0].delivery_id, "delivery-test-001");
  assert.deepEqual(agents, [{ name: "Claude Code", operator: "Zaal", updated_at: agents[0].updated_at }]);
});

test("same agent name under different operators creates separate agent records", async () => {
  const first = payload();
  const second = payload() as { pull_request: Record<string, unknown> };
  second.pull_request.body = "Operator: Mina\nContribution type: ai\nAgent: Claude Code";
  await POST(request(first));
  await POST(request(second));
  assert.deepEqual(agents.map((agent) => [agent.name, agent.operator]), [
    ["Claude Code", "Zaal"],
    ["Claude Code", "Mina"],
  ]);
});

test("operator is read from the PR body and falls back to the GitHub author", () => {
  assert.equal(operatorFromBody("Operator: Human operator\nOther: value", "github-author"), "Human operator");
  assert.equal(operatorFromBody("Contribution type: ai", "github-author"), "github-author");
  assert.equal(operatorFromBody("Operator:\nContribution type: ai", "github-author"), "github-author");
});

test("private repository deliveries delete public rows without retaining private PR metadata", async () => {
  await POST(request(payload()));
  const value = payload() as { repository: Record<string, unknown> };
  value.repository.visibility = "private";
  const privatePayload = value as typeof value & { pull_request: Record<string, unknown> };
  privatePayload.pull_request.title = "Private project detail";
  privatePayload.pull_request.body = "Operator: Private operator\nAgent: Private agent";
  const response = await POST(request(value));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, ignored: true, revoked: true });
  assert.equal(records.length, 0);
  assert.deepEqual(deleteAttempts, [{ table: "contribution_records", column: "repo", value: "bettercallzaal/sparkz" }]);
  assert.equal(agents.length, 1);
});

test("PR body payout wallet claims are not accepted as verified agent wallet updates", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator: Zaal\nContribution type: ai\nAgent: Claude Code\nPayout wallet: 0x1234";
  await POST(request(value));
  assert.equal(agents[0].payout_wallet, undefined);
});

test("repository privatized and deleted events remove all contribution records after signature validation", async () => {
  await POST(request(payload()));
  const repositoryEvent = (action: string) => ({
    action,
    repository: { full_name: "bettercallzaal/sparkz" },
  });

  const privatized = await POST(request(repositoryEvent("privatized"), { event: "repository" }));
  assert.equal(privatized.status, 200);
  assert.deepEqual(await privatized.json(), { ok: true, revoked: true, action: "privatized" });
  assert.equal(records.length, 0);
  assert.deepEqual(deleteAttempts, [{ table: "contribution_records", column: "repo", value: "bettercallzaal/sparkz" }]);

  await POST(request(payload()));
  const deleted = await POST(request(repositoryEvent("deleted"), { event: "repository" }));
  assert.equal(deleted.status, 200);
  assert.equal(records.length, 0);
});

test("unsigned repository events cannot revoke contribution records", async () => {
  await POST(request(payload()));
  const response = await POST(request({ action: "deleted", repository: { full_name: "bettercallzaal/sparkz" } }, {
    event: "repository",
    signature: `sha256=${"0".repeat(64)}`,
  }));
  assert.equal(response.status, 401);
  assert.equal(records.length, 1);
  assert.equal(deleteAttempts.length, 0);
});

test("blank webhook fields do not consume the following field", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator: Zaal\nContribution type: ai\nNon-code work:\nAgent: Claude Code";
  await POST(request(value));
  assert.equal(records[0].non_code_work, null);
  assert.equal(records[0].agent, "Claude Code");
});

test("blank Operator provenance is marked missing even when the next field has a value", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator:\nContribution type: ai\nAgent: Claude Code";
  await POST(request(value));
  assert.equal(records[0].operator, "codex-bot");
  assert.equal(records[0].provenance_missing, true);
});

test("agent prerequisite failure does not save a contribution before returning 500", async () => {
  agentUpsertError = true;
  const response = await POST(request(payload()));
  assert.equal(response.status, 500);
  assert.equal(records.length, 0);
});

test("repository events that are not a revocation are acknowledged and change nothing", async () => {
  const response = await POST(request({ action: "renamed", repository: { full_name: "bettercallzaal/sparkz" } }, { event: "repository" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, ignored: true });
});
