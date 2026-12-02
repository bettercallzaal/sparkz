import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { POST, operatorFromBody } from "./route";

const SECRET = "test-webhook-secret";
const savedSecret = process.env.GITHUB_WEBHOOK_SECRET;
let records: Record<string, unknown>[];
let agents: Record<string, unknown>[];
let upsertAttempts = 0;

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
        assert.equal(options.onConflict, "name");
        const index = agents.findIndex((r) => r.name === row.name);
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
    repository: { full_name: "bettercallzaal/sparkz" },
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

test("actual PR template keeps blank contribution fields empty and uses the GitHub author", async () => {
  const body = readFileSync(".github/PULL_REQUEST_TEMPLATE.md", "utf8");
  const response = await POST(request(payload({
    pull_request: { ...payload().pull_request, body },
  })));

  assert.equal(response.status, 200);
  assert.equal(records[0].operator, "codex-bot");
  assert.equal(records[0].contribution_type, null);
  assert.equal(records[0].provenance_missing, true);
  assert.equal(records[0].agent, null);
  assert.deepEqual(records[0].closed_issue_numbers, []);
  assert.equal(records[0].bounty_url, null);
  assert.equal(records[0].hearth_id, null);
  assert.equal(records[0].models, null);
  assert.equal(records[0].process_and_skills, null);
  assert.equal(records[0].shareable_outputs, null);
  assert.equal(agents.length, 0);
});


test("blank Operator with a valid contribution type remains provenance-missing", async () => {
  const template = readFileSync(".github/PULL_REQUEST_TEMPLATE.md", "utf8");
  const body = template.replace("Contribution type: human | ai | mixed", "Contribution type: ai");
  const response = await POST(request(payload({
    pull_request: { ...payload().pull_request, body },
  })));

  assert.equal(response.status, 200);
  assert.equal(records[0].operator, "codex-bot");
  assert.equal(records[0].contribution_type, "ai");
  assert.equal(records[0].provenance_missing, true);
});
