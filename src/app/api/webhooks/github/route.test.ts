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

function installDb() {
  const from = (table: string) => ({
    upsert: (row: Record<string, unknown>, options: { onConflict?: string }) => {
      upsertAttempts++;
      if (table === "contribution_records") {
        assert.equal(options.onConflict, "repo,pr_number");
        const index = records.findIndex((r) => r.repo === row.repo && r.pr_number === row.pr_number);
        if (index < 0) records.push(row);
        else records[index] = { ...records[index], ...row };
      } else {
        assert.equal(table, "agents");
        assert.equal(options.onConflict, "operator,name");
        if (agentUpsertError) return Promise.resolve({ data: null, error: new Error("failed") });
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
    repository: { full_name: "bettercallzaal/sparkz", private: false },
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

test("private repository delivery is ignored while public delivery is recorded", async () => {
  const privateResponse = await POST(request(payload({ repository: { full_name: "private/repo", private: true } })));
  assert.deepEqual(await privateResponse.json(), { ok: true, ignored: true });
  assert.equal(records.length, 0);
  const publicResponse = await POST(request(payload()));
  assert.deepEqual(await publicResponse.json(), { ok: true, recorded: true });
  assert.equal(records.length, 1);
});

test("empty provenance field does not consume the following line", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator: Zaal\nModels:\nAgent: Claude Code";
  const response = await POST(request(value));
  assert.equal(response.status, 200);
  assert.equal(records.length, 1);
  assert.equal(records[0].models, null);
  assert.equal(records[0].agent, "Claude Code");
});

test("empty Operator line falls back to the author and does not take the next line", async () => {
  assert.equal(operatorFromBody("Operator:\nAgent: Claude Code", "codex-bot"), "codex-bot");
  assert.equal(operatorFromBody("Operator: Zaal\nAgent: x", "codex-bot"), "Zaal");
});

test("blank Operator is missing provenance even when author fallback and contribution type exist", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator:   \nContribution type: ai\nAgent: Claude Code";
  await POST(request(value));
  assert.equal(records[0].operator, "codex-bot");
  assert.equal(records[0].contribution_type, "ai");
  assert.equal(records[0].provenance_missing, true);
});

test("public PR payout wallet is ignored and cannot overwrite an agent payout wallet", async () => {
  agents = [{ name: "Claude Code", operator: "Zaal", payout_wallet: "0xVERIFIED" }];
  const a = payload() as { pull_request: Record<string, unknown> };
  a.pull_request.body = "Operator: Zaal\nAgent: Claude Code\nPayout wallet: 0xAAA";
  const response = await POST(request(a));
  assert.equal(response.status, 200);
  assert.equal(upsertAttempts, 2);
  assert.deepEqual(agents.map(({ name, operator }) => ({ name, operator })), [{ name: "Claude Code", operator: "Zaal" }]);
  assert.equal(agents.length, 1);
  assert.equal(agents[0].payout_wallet, "0xVERIFIED");
});

test("same agent name is stored separately for two operators", async () => {
  const first = payload() as { pull_request: Record<string, unknown> };
  first.pull_request.body = "Operator: Zaal\nAgent: Claude Code";
  const second = payload() as { pull_request: Record<string, unknown> };
  second.pull_request.body = "Operator: Another operator\nAgent: Claude Code";
  assert.equal((await POST(request(first))).status, 200);
  assert.equal((await POST(request(second))).status, 200);
  assert.deepEqual(agents.map(({ name, operator }) => ({ name, operator })), [
    { name: "Claude Code", operator: "Zaal" },
    { name: "Claude Code", operator: "Another operator" },
  ]);
});

test("payout wallet test fails if the agent upsert fails", async () => {
  agentUpsertError = true;
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator: Zaal\nAgent: Claude Code\nPayout wallet: 0xAAA";
  const response = await POST(request(value));
  assert.equal(response.status, 500);
  assert.equal(upsertAttempts, 2);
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
  assert.equal(records[0].pr_number, 12);
  assert.equal(records[0].operator, "Zaal");
  assert.deepEqual(records[0].closed_issue_numbers, [45]);
  assert.equal(records[0].bounty_status, "unfunded");
  assert.equal(records[0].delivery_id, "delivery-test-001");
  assert.deepEqual(agents, [{ name: "Claude Code", operator: "Zaal", updated_at: agents[0].updated_at }]);
});

test("operator is read from the PR body and falls back to the GitHub author", () => {
  assert.equal(operatorFromBody("Operator: Human operator\nOther: value", "github-author"), "Human operator");
  assert.equal(operatorFromBody("Contribution type: ai", "github-author"), "github-author");
});
