import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { POST, operatorFromBody } from "./route";

const SECRET = "test-webhook-secret";
const HEARTH_ID = "11111111-1111-4111-8111-111111111111";
const savedSecret = process.env.GITHUB_WEBHOOK_SECRET;
let records: Record<string, unknown>[];
let agents: Record<string, unknown>[];
let hearths: Array<{ id: string; slug: string; metadata: Record<string, string> }>;
let writeAttempts = 0;
let agentInsertError = false;
let hearthLookupError = false;
let deliveries: Record<string, unknown>[];
let deliveryLookupError = false;

function likeMatch(pattern: string, value: unknown): boolean {
  const literal = pattern.replace(/\\(.)/g, "$1");
  return typeof value === "string" && value.toLowerCase() === literal.toLowerCase();
}

function installDb() {
  const from = (table: string) => ({
    select: (columns: string) => {
      if (table === "contribution_records") {
        assert.equal(columns, "agent, operator, operator_is_author, author");
        const filters: Array<[string, unknown]> = [];
        const chain = {
          eq: (col: string, value: unknown) => {
            filters.push([col, value]);
            return chain;
          },
          maybeSingle: () => Promise.resolve({
            data: records.find((r) => filters.every(([col, value]) => r[col] === value)) ?? null,
            error: null,
          }),
        };
        return chain;
      }
      if (table === "github_webhook_deliveries") {
        assert.equal(columns, "delivery_id");
        return {
          eq: (col: string, value: unknown) => ({
            maybeSingle: () => {
              if (deliveryLookupError) return Promise.resolve({ data: null, error: { message: "failed" } });
              return Promise.resolve({ data: deliveries.find((d) => d[col] === value) ?? null, error: null });
            },
          }),
        };
      }
      assert.equal(table, "hearths");
      assert.equal(columns, "id, slug");
      const filters: Array<[string, string]> = [];
      const chain = {
        ilike: (col: string, pattern: string) => {
          filters.push([col.replace("metadata->>", ""), pattern]);
          return chain;
        },
        limit: () => {
          if (hearthLookupError) return Promise.resolve({ data: null, error: { message: "failed" } });
          const data = hearths
            .filter((h) => filters.every(([key, pattern]) => likeMatch(pattern, h.metadata[key])))
            .map(({ id, slug }) => ({ id, slug }));
          return Promise.resolve({ data, error: null });
        },
      };
      return chain;
    },
    insert: (row: Record<string, unknown>) => {
      writeAttempts++;
      const duplicate = Promise.resolve({ data: null, error: { message: "duplicate", code: "23505" } });
      if (table === "contribution_records") {
        if (records.some((r) => r.repo === row.repo && r.pr_number === row.pr_number)) return duplicate;
        records.push(row);
      } else if (table === "github_webhook_deliveries") {
        if (deliveries.some((d) => d.delivery_id === row.delivery_id)) return duplicate;
        deliveries.push(row);
      } else {
        assert.equal(table, "agents");
        if (agentInsertError) return Promise.resolve({ data: null, error: { message: "failed", code: "XX000" } });
        if (agents.some((r) => r.name === row.name && r.operator === row.operator)) return duplicate;
        agents.push(row);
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
      body: "Operator: zaal-dev\nContribution type: ai\nAgent: Claude Code\nIssue closed: #45\nBounty link: https://poidh.xyz/bounty/1",
      user: { id: 501, login: "zaal-dev" },
      head: { repo: { full_name: "someone/sparkz-fork" } },
    },
    ...overrides,
  };
}

function request(body: unknown, options: { signature?: string; event?: string; deliveryId?: string | null } = {}) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const signature = options.signature ?? `sha256=${createHmac("sha256", SECRET).update(raw).digest("hex")}`;
  return new NextRequest("https://trysparkz.com/api/webhooks/github", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-hub-signature-256": signature,
      "x-github-event": options.event ?? "pull_request",
      ...(options.deliveryId === null ? {} : { "x-github-delivery": options.deliveryId ?? "delivery-test-001" }),
    },
    body: raw,
  });
}

beforeEach(() => {
  process.env.GITHUB_WEBHOOK_SECRET = SECRET;
  records = [];
  agents = [];
  hearths = [{ id: HEARTH_ID, slug: "sparkz", metadata: { repo_owner: "BetterCallZaal", repo_name: "sparkz" } }];
  writeAttempts = 0;
  agentInsertError = false;
  hearthLookupError = false;
  deliveries = [];
  deliveryLookupError = false;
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

test("merged delivery records the contribution once and a redelivery does nothing", async () => {
  const first = await POST(request(payload()));
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { ok: true, recorded: true });
  assert.equal(writeAttempts, 3); // record, agent, delivery log
  const second = await POST(request(payload()));
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { ok: true, duplicate: true });
  assert.equal(writeAttempts, 3);
  assert.equal(records.length, 1);
  assert.equal(records[0].repo, "bettercallzaal/sparkz");
  assert.equal(records[0].pr_number, 12);
  assert.equal(records[0].operator, "zaal-dev");
  assert.equal(records[0].operator_is_author, true);
  assert.deepEqual(records[0].closed_issue_numbers, [45]);
  assert.equal(records[0].bounty_status, "unfunded");
  assert.equal(records[0].hearth_id, HEARTH_ID);
  assert.equal(records[0].delivery_id, "delivery-test-001");
  assert.deepEqual(agents, [{ name: "Claude Code", operator: "zaal-dev" }]);
  assert.deepEqual(deliveries, [{ delivery_id: "delivery-test-001", repo: "bettercallzaal/sparkz", pr_number: 12 }]);
});

test("a later delivery for the same pull request keeps the first record", async () => {
  await POST(request(payload()));
  const edited = payload() as { pull_request: Record<string, unknown> };
  edited.pull_request.body = "Operator: zaal-dev\nContribution type: human\nAgent: Other Agent";
  const response = await POST(request(edited, { deliveryId: "delivery-test-002" }));
  assert.equal(response.status, 200);
  assert.equal(records.length, 1);
  assert.equal(records[0].contribution_type, "ai");
  assert.equal(records[0].agent, "Claude Code");
  assert.equal(records[0].delivery_id, "delivery-test-001");
  assert.deepEqual(agents, [{ name: "Claude Code", operator: "zaal-dev" }]);
  assert.equal(deliveries.length, 2);
});

test("a later delivery cannot add an agent the first record did not name", async () => {
  const first = payload() as { pull_request: Record<string, unknown> };
  first.pull_request.body = "Operator: zaal-dev\nContribution type: human";
  await POST(request(first));
  const later = payload() as { pull_request: Record<string, unknown> };
  later.pull_request.body = "Operator: zaal-dev\nAgent: New Agent";
  const response = await POST(request(later, { deliveryId: "delivery-test-002" }));
  assert.equal(response.status, 200);
  assert.equal(records[0].agent, null);
  assert.equal(agents.length, 0);
});

test("a retry after a failed agent write completes it from the stored record, not the new body", async () => {
  agentInsertError = true;
  assert.equal((await POST(request(payload()))).status, 500);
  agentInsertError = false;
  const edited = payload() as { pull_request: Record<string, unknown> };
  edited.pull_request.body = "Operator: zaal-dev\nAgent: Other Agent";
  const response = await POST(request(edited, { deliveryId: "delivery-test-002" }));
  assert.equal(response.status, 200);
  assert.deepEqual(agents, [{ name: "Claude Code", operator: "zaal-dev" }]);
});

test("a delivery that failed part way is retried in full and stays one record", async () => {
  agentInsertError = true;
  const failed = await POST(request(payload()));
  assert.equal(failed.status, 500);
  assert.equal(records.length, 1);
  assert.equal(deliveries.length, 0);
  agentInsertError = false;
  const retried = await POST(request(payload()));
  assert.equal(retried.status, 200);
  assert.equal(records.length, 1);
  assert.deepEqual(agents, [{ name: "Claude Code", operator: "zaal-dev" }]);
  assert.equal(deliveries.length, 1);
});

test("a delivery without a delivery id is rejected before any write", async () => {
  const response = await POST(request(payload(), { deliveryId: null }));
  assert.equal(response.status, 400);
  assert.equal(writeAttempts, 0);
});

test("delivery lookup failure returns 500 before any write", async () => {
  deliveryLookupError = true;
  const response = await POST(request(payload()));
  assert.equal(response.status, 500);
  assert.equal(writeAttempts, 0);
});

test("Hearth comes from the repository mapping, not from a Hearth ID line in the body", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator: zaal-dev\nHearth ID: 22222222-2222-4222-8222-222222222222";
  await POST(request(value));
  assert.equal(records[0].hearth_id, HEARTH_ID);

});

test("a repository with no mapped Hearth is ignored", async () => {
  const value = payload({ repository: { full_name: "other/repo" } }) as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Hearth ID: 22222222-2222-4222-8222-222222222222";
  const response = await POST(request(value));
  assert.deepEqual(await response.json(), { ok: true, ignored: true });
  assert.equal(writeAttempts, 0);
});

test("repository name with like wildcards matches only itself", async () => {
  hearths = [{ id: HEARTH_ID, slug: "sparkz", metadata: { repo_owner: "org", repo_name: "a_b" } }];
  const response = await POST(request(payload({ repository: { full_name: "org/axb" } })));
  assert.deepEqual(await response.json(), { ok: true, ignored: true });
  assert.equal(records.length, 0);
});

test("a repository mapped to two Hearths is ignored", async () => {
  hearths.push({ id: "33333333-3333-4333-8333-333333333333", slug: "sparkz", metadata: { repo_owner: "bettercallzaal", repo_name: "sparkz" } });
  const response = await POST(request(payload()));
  assert.deepEqual(await response.json(), { ok: true, ignored: true });
  assert.equal(records.length, 0);
});

test("a repository mapped in the database but not configured in source is ignored", async () => {
  hearths = [{ id: HEARTH_ID, slug: "other", metadata: { repo_owner: "other", repo_name: "repo" } }];
  const response = await POST(request(payload({ repository: { full_name: "other/repo" } })));
  assert.deepEqual(await response.json(), { ok: true, ignored: true });
  assert.equal(writeAttempts, 0);
});

test("a Hearth slug that disagrees with the source mapping links no Hearth", async () => {
  hearths = [{ id: HEARTH_ID, slug: "not-sparkz", metadata: { repo_owner: "bettercallzaal", repo_name: "sparkz" } }];
  const response = await POST(request(payload()));
  assert.deepEqual(await response.json(), { ok: true, ignored: true });
  assert.equal(writeAttempts, 0);
});

test("Hearth lookup failure returns 500 before any write", async () => {
  hearthLookupError = true;
  const response = await POST(request(payload()));
  assert.equal(response.status, 500);
  assert.equal(writeAttempts, 0);
});

test("the repository is the signed base repository, never the head fork", async () => {
  const value = payload() as Record<string, unknown>;
  delete value.repository;
  const response = await POST(request(value));
  assert.equal(response.status, 400);
  assert.equal(records.length, 0);
});

test("a PR body cannot mark its bounty as paid", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator: zaal-dev\nBounty link: https://poidh.xyz/bounty/1\nBounty status: paid";
  await POST(request(value));
  assert.equal(records[0].bounty_status, "unfunded");
});

test("a payout wallet in the body is never written and an existing agent is never changed", async () => {
  agents = [{ name: "Claude Code", operator: "zaal-dev", payout_wallet: "0xVERIFIED" }];
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.user = { id: 777, login: "someone-else" };
  value.pull_request.body = "Operator: someone-else\nAgent: Claude Code\nPayout wallet: 0xAAA";
  const response = await POST(request(value));
  assert.equal(response.status, 200);
  // Agents are keyed by operator and name, so the other operator gets a separate row
  // with no wallet, and the existing row is untouched.
  assert.deepEqual(agents, [
    { name: "Claude Code", operator: "zaal-dev", payout_wallet: "0xVERIFIED" },
    { name: "Claude Code", operator: "someone-else" },
  ]);
});

test("the same agent name is stored separately for two operators who are each the author", async () => {
  const first = payload() as { pull_request: Record<string, unknown> };
  first.pull_request.body = "Operator: zaal-dev\nAgent: Claude Code";
  const second = payload() as { pull_request: Record<string, unknown> };
  second.pull_request.number = 13;
  second.pull_request.user = { id: 777, login: "someone-else" };
  second.pull_request.body = "Operator: someone-else\nAgent: Claude Code";
  assert.equal((await POST(request(first, { deliveryId: "d-1" }))).status, 200);
  assert.equal((await POST(request(second, { deliveryId: "d-2" }))).status, 200);
  assert.deepEqual(agents, [
    { name: "Claude Code", operator: "zaal-dev" },
    { name: "Claude Code", operator: "someone-else" },
  ]);
});

test("a private repository delivery is ignored before any write", async () => {
  const response = await POST(request(payload({ repository: { full_name: "bettercallzaal/sparkz", private: true } })));
  assert.deepEqual(await response.json(), { ok: true, ignored: true });
  assert.equal(records.length, 0);
  assert.equal(agents.length, 0);
  assert.equal(writeAttempts, 0);
});

test("a new agent row never carries a payout wallet from the body", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator: zaal-dev\nAgent: New Agent\nPayout wallet: 0xAAA";
  await POST(request(value));
  assert.deepEqual(agents, [{ name: "New Agent", operator: "zaal-dev" }]);
});

test("an agent is not bound to an operator the PR author is not", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator: Somebody Else\nAgent: New Agent";
  const response = await POST(request(value));
  assert.equal(response.status, 200);
  assert.equal(records[0].agent, "New Agent");
  assert.equal(agents.length, 0);
});

test("a declared operator who is not the PR author is stored marked unconfirmed", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator: Somebody Else\nContribution type: ai\nAgent: New Agent";
  const response = await POST(request(value));
  assert.equal(response.status, 200);
  assert.equal(records[0].operator, "Somebody Else");
  assert.equal(records[0].author, "zaal-dev");
  assert.equal(records[0].operator_is_author, false);
  assert.equal(agents.length, 0);
});

test("agent insert failure other than a duplicate returns 500", async () => {
  agentInsertError = true;
  const response = await POST(request(payload()));
  assert.equal(response.status, 500);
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
  assert.equal(records[0].operator, "zaal-dev");
  assert.equal(records[0].contribution_type, null);
  assert.equal(records[0].provenance_missing, true);
  assert.equal(records[0].agent, null);
  assert.deepEqual(records[0].closed_issue_numbers, []);
  assert.equal(records[0].bounty_url, null);
  assert.equal(records[0].hearth_id, HEARTH_ID);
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
  assert.equal(records[0].operator, "zaal-dev");
  assert.equal(records[0].contribution_type, "ai");
  assert.equal(records[0].provenance_missing, true);
});
