import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { isContributionAfterRepublication, isRepositoryContributionRevoked } from "@/lib/fractal-latest";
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
let revokeDuringAgentInsert = false;
let afterAccessRead: (() => void) | null = null;
let deleteAttempts: { table: string; column: string; value: unknown }[];
let repoAccess = new Map<number, { repo_id: number; repo: string; revoked: boolean; updated_at?: string }>();

function likeMatch(pattern: string, value: unknown): boolean {
  const literal = pattern.replace(/\\(.)/g, "$1");
  return typeof value === "string" && value.toLowerCase() === literal.toLowerCase();
}

function installDb() {
  type UpdateQuery = {
    then: (resolve: (value: { data: null; error: null }) => void) => void;
    is: (column: string, value: null) => Promise<{ data: null; error: null }>;
    lt: (column: string, value: string) => UpdateQuery;
  };
  const from = (table: string) => ({
    delete: () => ({
      eq: (column: string, value: unknown) => {
        const run = (nullColumn?: string, nullValue?: null) => {
          deleteAttempts.push({ table, column: nullColumn ? `${column}+${nullColumn}` : column, value: nullColumn ? [value, nullValue] : value });
          records = records.filter((r) => !(table === "contribution_records" && r[column] === value && (!nullColumn || r[nullColumn] == null)));
          return Promise.resolve({ data: null, error: null });
        };
        return { then: (resolve: (value: { data: null; error: null }) => void) => run().then(resolve), is: (nullColumn: string, nullValue: null) => run(nullColumn, nullValue) };
      },
      or: (filter: string) => {
        deleteAttempts.push({ table, column: "or", value: filter });
        const [idPart, namePart] = filter.split(",");
        const id = Number(idPart.split(".")[2]);
        const name = namePart.split(".").slice(2).join(".");
        records = records.filter((r) => !(table === "contribution_records" && (r.repo_id === id || r.repo === name)));
        return Promise.resolve({ data: null, error: null });
      },
    }),
    update: (values: Record<string, unknown>) => ({
      eq: (column: string, name: unknown) => {
        let newerThan: string | null = null;
        const run = () => {
          if (table === "repository_contribution_access" && column === "repo_id") {
            const id = Number(name);
            const existing = repoAccess.get(id);
            if (existing && (!newerThan || Date.parse(existing.updated_at ?? "") < Date.parse(newerThan))) {
              repoAccess.set(id, { ...existing, ...values });
            }
          } else {
            records = records.map((r) => column === "repo_id" && r.repo_id === name ? { ...r, ...values } : r);
          }
          return { data: null, error: null };
        };
        const query: UpdateQuery = {
          then: (resolve: (value: { data: null; error: null }) => void) => resolve(run()),
          is: (_nullColumn: string, _value: null) => {
            records = records.map((r) => r.repo === name && r.repo_id == null ? { ...r, ...values } : r);
            return Promise.resolve({ data: null, error: null });
          },
          lt: (_timeColumn: string, time: string) => { newerThan = time; return query; },
        };
        return query;
      },
    }),
    select: (columns: string) => {
      if (table === "repository_contribution_access") {
        return {
          eq: (_column: string, id: unknown) => ({
            maybeSingle: () => {
              const data = repoAccess.get(Number(id)) ?? null;
              const hook = afterAccessRead;
              afterAccessRead = null;
              hook?.();
              return Promise.resolve({ data, error: null });
            },
          }),
        };
      }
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
    upsert: (row: Record<string, unknown>, options: { onConflict?: string; ignoreDuplicates?: boolean }) => {
      assert.equal(table, "repository_contribution_access");
      const id = Number(row.repo_id);
      if (options.ignoreDuplicates && repoAccess.has(id)) return Promise.resolve({ data: null, error: null });
      repoAccess.set(id, {
        repo_id: id,
        repo: String(row.repo),
        revoked: Boolean(row.revoked ?? repoAccess.get(id)?.revoked),
        updated_at: String(row.updated_at ?? repoAccess.get(id)?.updated_at ?? ""),
      });
      return Promise.resolve({ data: null, error: null });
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
        if (agents.some((r) => r.name === row.name)) return duplicate;
        agents.push(row);
        if (revokeDuringAgentInsert) {
          repoAccess.set(123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: true });
        }
      }
      return Promise.resolve({ data: null, error: null });
    },
  });
  setServiceClientForTests({ from });
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    action: "closed",
    repository: { id: 123, full_name: "bettercallzaal/sparkz", visibility: "public", updated_at: "2026-11-30T18:00:00Z" },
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
  if (typeof body !== "string" && options.event === "repository") {
    const event = body as { action?: string; repository?: Record<string, unknown> };
    if (event.repository && !event.repository.updated_at) {
      event.repository.updated_at = event.action === "publicized" ? "2026-12-01T10:00:00Z" : "2026-11-30T18:00:00Z";
    }
  }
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
  revokeDuringAgentInsert = false;
  afterAccessRead = null;
  deleteAttempts = [];
  repoAccess = new Map();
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
  assert.equal(records[0].repo, "github-repo:123");
  assert.equal(records[0].repo_id, 123);
  assert.equal(records[0].repo_visibility, "public");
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
  const value = payload({ repository: { id: 777, full_name: "other/repo", visibility: "public", updated_at: "2026-11-30T18:00:00Z" } }) as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Hearth ID: 22222222-2222-4222-8222-222222222222";
  const response = await POST(request(value));
  assert.deepEqual(await response.json(), { ok: true, ignored: true });
  assert.equal(writeAttempts, 0);
});

test("a public repository with no mapped Hearth writes no access row", async () => {
  const unmapped = payload({ repository: { id: 777, full_name: "other/repo", visibility: "public", updated_at: "2026-11-30T18:00:00Z" } });
  assert.deepEqual(await (await POST(request(unmapped, { deliveryId: "d-unmapped" }))).json(), { ok: true, ignored: true });
  // Sparkz stores nothing about a repository it does not record: no access row, no record.
  assert.equal(repoAccess.has(777), false);
  assert.equal(records.length, 0);
  // A mapped repository's first public delivery still creates its access row.
  await POST(request(payload(), { deliveryId: "d-mapped" }));
  assert.equal(repoAccess.get(123)?.revoked, false);
  assert.equal(records.length, 1);
});

test("repository name with like wildcards matches only itself", async () => {
  hearths = [{ id: HEARTH_ID, slug: "sparkz", metadata: { repo_owner: "org", repo_name: "a_b" } }];
  const response = await POST(request(payload({ repository: { id: 778, full_name: "org/axb", visibility: "public", updated_at: "2026-11-30T18:00:00Z" } })));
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
  const response = await POST(request(payload({ repository: { id: 777, full_name: "other/repo", visibility: "public", updated_at: "2026-11-30T18:00:00Z" } })));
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
  assert.deepEqual(agents, [{ name: "Claude Code", operator: "zaal-dev", payout_wallet: "0xVERIFIED" }]);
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

test("an older merge delivered after the first public delivery is recorded", async () => {
  const newer = payload() as { pull_request: Record<string, unknown> };
  const older = payload() as { pull_request: Record<string, unknown> };
  newer.pull_request.merged_at = "2026-11-30T18:00:00Z";
  older.pull_request.number = 11;
  older.pull_request.merged_at = "2026-11-30T17:00:00Z";
  await POST(request(newer, { deliveryId: "delivery-newer" }));
  const response = await POST(request(older, { deliveryId: "delivery-older" }));
  assert.equal(response.status, 200);
  assert.equal(records.length, 2);
});

test("private repository deliveries delete public rows without retaining private PR metadata", async () => {
  await POST(request(payload(), { deliveryId: "delivery-public" }));
  const value = payload() as { repository: Record<string, unknown> };
  value.repository.visibility = "private";
  const privatePayload = value as typeof value & { pull_request: Record<string, unknown> };
  privatePayload.pull_request.title = "Private project detail";
  privatePayload.pull_request.body = "Operator: Private operator\nAgent: Private agent";
  const response = await POST(request(value, { deliveryId: "delivery-private" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, ignored: true, revoked: true });
  assert.equal(records.length, 0);
  assert.deepEqual(deleteAttempts, [
    { table: "contribution_records", column: "repo_id", value: 123 },
    { table: "contribution_records", column: "repo+repo_id", value: ["bettercallzaal/sparkz", null] },
  ]);
  assert.equal(agents.length, 1);
});

test("repository privatized and deleted events revoke by immutable id", async () => {
  await POST(request(payload(), { deliveryId: "delivery-first" }));
  const repositoryEvent = (action: string, updatedAt?: string) => ({
    action,
    repository: { id: 123, full_name: "bettercallzaal/sparkz", ...(updatedAt ? { updated_at: updatedAt } : {}) },
  });

  const privatized = await POST(request(repositoryEvent("privatized"), { event: "repository" }));
  assert.equal(privatized.status, 200);
  assert.deepEqual(await privatized.json(), { ok: true, revoked: true, action: "privatized" });
  assert.equal(records.length, 0);
  assert.equal(repoAccess.get(123)?.revoked, true);
  assert.equal(deleteAttempts[0].column, "repo_id");

  await POST(request(payload(), { deliveryId: "delivery-second" }));
  const deleted = await POST(request(repositoryEvent("deleted", "2026-11-30T19:00:00Z"), { event: "repository" }));
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { ok: true, revoked: true, action: "deleted" });
  assert.equal(records.length, 0);
  assert.equal(repoAccess.get(123)?.revoked, true);
  assert.equal(repoAccess.get(123)?.updated_at, "2026-11-30T19:00:00.000Z");
});

test("rename backfills owner-qualified legacy rows so later privatization removes them", async () => {
  records.push({ repo: "bettercallzaal/sparkz", repo_id: null, pr_number: 7, title: "Legacy" });
  const renamed = await POST(request({
    action: "renamed",
    // A public rename keeps the records; a private or unstated one deletes them (tested below).
    repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed", visibility: "public" },
    changes: { repository: { name: { from: "sparkz" } } },
  }, { event: "repository" }));
  assert.equal(renamed.status, 200);
  assert.deepEqual(records, [{ repo: "bettercallzaal/sparkz-renamed", repo_id: 123, pr_number: 7, title: "Legacy" }]);
  assert.equal(repoAccess.get(123)?.updated_at, new Date(0).toISOString());
  const revoked = await POST(request({ action: "privatized", repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed" } }, { event: "repository" }));
  assert.equal(revoked.status, 200);
  assert.equal(records.length, 0);
});

test("a private repository renamed with no prior access row ends revoked", async () => {
  const renamed = await POST(request({
    action: "renamed",
    repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed", visibility: "private" },
    changes: { repository: { name: { from: "sparkz" } } },
  }, { event: "repository" }));
  assert.equal(renamed.status, 200);
  assert.equal(repoAccess.get(123)?.revoked, true);
});

test("a public repository renamed with no prior access row starts open", async () => {
  await POST(request({ action: "renamed", repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed", visibility: "public" } }, { event: "repository" }));
  assert.equal(repoAccess.get(123)?.revoked, false);
});

test("a repository renamed with no visibility field and no prior access row starts revoked", async () => {
  const renamed = await POST(request({ action: "renamed", repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed" } }, { event: "repository" }));
  assert.equal(renamed.status, 200);
  assert.equal(repoAccess.get(123)?.revoked, true);
});

test("a private rename revokes an existing open access row and keeps its updated_at", async () => {
  repoAccess.set(123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: false, updated_at: "2026-12-01T10:00:00.000Z" });
  const renamed = await POST(request({ action: "renamed", repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed", visibility: "private" } }, { event: "repository" }));
  assert.equal(renamed.status, 200);
  assert.equal(repoAccess.get(123)?.revoked, true);
  assert.equal(repoAccess.get(123)?.repo, "bettercallzaal/sparkz-renamed");
  assert.equal(repoAccess.get(123)?.updated_at, "2026-12-01T10:00:00.000Z");
});

test("a rename with no visibility field revokes an existing open access row", async () => {
  repoAccess.set(123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: false, updated_at: "2026-12-01T10:00:00.000Z" });
  await POST(request({ action: "renamed", repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed" } }, { event: "repository" }));
  assert.equal(repoAccess.get(123)?.revoked, true);
});

test("a private rename revokes an open row inserted concurrently with the read", async () => {
  afterAccessRead = () => repoAccess.set(123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: false, updated_at: "2026-11-01T00:00:00.000Z" });
  const renamed = await POST(request({ action: "renamed", repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed", visibility: "private" } }, { event: "repository" }));
  assert.equal(renamed.status, 200);
  assert.equal(repoAccess.get(123)?.revoked, true);
  assert.equal(repoAccess.get(123)?.updated_at, "2026-11-01T00:00:00.000Z");
});

test("a public rename never reopens a revoked row, existing or inserted concurrently", async () => {
  repoAccess.set(123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: true, updated_at: "2026-12-01T10:00:00.000Z" });
  await POST(request({ action: "renamed", repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed", visibility: "public" } }, { event: "repository" }));
  assert.equal(repoAccess.get(123)?.revoked, true);
  assert.equal(repoAccess.get(123)?.repo, "bettercallzaal/sparkz-renamed");

  repoAccess = new Map();
  afterAccessRead = () => repoAccess.set(124, { repo_id: 124, repo: "bettercallzaal/other", revoked: true, updated_at: "2026-11-01T00:00:00.000Z" });
  await POST(request({ action: "renamed", repository: { id: 124, full_name: "bettercallzaal/other-renamed", visibility: "public" } }, { event: "repository" }));
  assert.equal(repoAccess.get(124)?.revoked, true);
  assert.equal(repoAccess.get(124)?.updated_at, "2026-11-01T00:00:00.000Z");
});

test("a private or no-visibility rename deletes the repository's public records", async () => {
  for (const visibility of ["private", "internal", undefined]) {
    records = [
      { repo: "bettercallzaal/sparkz", repo_id: 123, pr_number: 1, title: "Keyed" },
      { repo: "bettercallzaal/sparkz", repo_id: null, pr_number: 2, title: "Legacy" },
      { repo: "bettercallzaal/other", repo_id: 999, pr_number: 3, title: "Other repo" },
    ];
    repoAccess = new Map([[123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: false, updated_at: "2026-12-01T10:00:00.000Z" }]]);
    const response = await POST(request({
      action: "renamed",
      repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed", ...(visibility ? { visibility } : {}) },
      changes: { repository: { name: { from: "sparkz" } } },
    }, { event: "repository" }));
    assert.deepEqual(await response.json(), { ok: true, renamed: true, revoked: true }, String(visibility));
    assert.deepEqual(records.map((r) => r.pr_number), [3], String(visibility));
    assert.equal(repoAccess.get(123)?.revoked, true);
  }
});

test("a private rename deletes only by id: rows of an earlier holder of the new name survive", async () => {
  records = [
    { repo: "bettercallzaal/sparkz", repo_id: null, pr_number: 1, title: "This repo, legacy, previous name" },
    { repo: "bettercallzaal/sparkz-renamed", repo_id: null, pr_number: 2, title: "Earlier holder of the new name" },
    { repo: "bettercallzaal/sparkz-renamed", repo_id: 999, pr_number: 3, title: "Another repository id" },
  ];
  repoAccess = new Map([[123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: false, updated_at: "2026-12-01T10:00:00.000Z" }]]);
  const response = await POST(request({
    action: "renamed",
    repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed", visibility: "private" },
    changes: { repository: { name: { from: "sparkz" } } },
  }, { event: "repository" }));
  assert.deepEqual(await response.json(), { ok: true, renamed: true, revoked: true });
  assert.deepEqual(records.map((r) => r.pr_number), [2, 3]);
  assert.deepEqual(deleteAttempts, [{ table: "contribution_records", column: "repo_id", value: 123 }]);
});

test("privatizing deletes legacy rows by name only when they have no repo_id", async () => {
  records = [
    { repo: "bettercallzaal/sparkz", repo_id: null, pr_number: 1, title: "Legacy, this name" },
    { repo: "bettercallzaal/sparkz", repo_id: 123, pr_number: 2, title: "This repository" },
    { repo: "bettercallzaal/sparkz", repo_id: 456, pr_number: 3, title: "Another repository id under the same name" },
  ];
  const response = await POST(request({ action: "privatized", repository: { id: 123, full_name: "bettercallzaal/sparkz" } }, { event: "repository" }));
  assert.deepEqual(await response.json(), { ok: true, revoked: true, action: "privatized" });
  assert.deepEqual(records.map((r) => r.pr_number), [3]);
});

test("a public rename keeps the repository's records", async () => {
  records = [{ repo: "bettercallzaal/sparkz", repo_id: 123, pr_number: 1, title: "Keyed" }];
  repoAccess = new Map([[123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: false, updated_at: "2026-12-01T10:00:00.000Z" }]]);
  const response = await POST(request({ action: "renamed", repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed", visibility: "public" } }, { event: "repository" }));
  assert.deepEqual(await response.json(), { ok: true, renamed: true });
  assert.equal(records.length, 1);
});

test("a private delivery older than the access row still revokes and deletes", async () => {
  await POST(request(payload(), { deliveryId: "delivery-public" }));
  repoAccess.set(123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: false, updated_at: "2026-12-05T00:00:00.000Z" });
  assert.equal(records.length, 1);
  const value = payload() as { repository: Record<string, unknown> };
  value.repository.visibility = "private";
  const response = await POST(request(value, { deliveryId: "delivery-private-old" }));
  assert.deepEqual(await response.json(), { ok: true, ignored: true, revoked: true });
  assert.equal(repoAccess.get(123)?.revoked, true);
  assert.equal(repoAccess.get(123)?.updated_at, "2026-12-05T00:00:00.000Z");
  assert.equal(records.length, 0);
});

test("privatization revokes a row inserted concurrently with the read", async () => {
  afterAccessRead = () => repoAccess.set(123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: false, updated_at: "2026-11-01T00:00:00.000Z" });
  const response = await POST(request({ action: "privatized", repository: { id: 123, full_name: "bettercallzaal/sparkz" } }, { event: "repository" }));
  assert.equal(response.status, 200);
  assert.equal(repoAccess.get(123)?.revoked, true);
});

test("a private delivery revokes a row inserted concurrently with the read", async () => {
  afterAccessRead = () => repoAccess.set(123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: false, updated_at: "2026-11-01T00:00:00.000Z" });
  const value = payload() as { repository: Record<string, unknown> };
  value.repository.visibility = "private";
  await POST(request(value, { deliveryId: "delivery-private-race" }));
  assert.equal(repoAccess.get(123)?.revoked, true);
});

test("republication records new public merges but rejects stale deliveries", async () => {
  await POST(request({ action: "privatized", repository: { id: 123, full_name: "bettercallzaal/sparkz" } }, { event: "repository" }));
  const publicized = await POST(request({ action: "publicized", repository: { id: 123, full_name: "bettercallzaal/sparkz" } }, { event: "repository" }));
  assert.equal(publicized.status, 200);
  assert.equal(repoAccess.get(123)?.revoked, false);

  const stale = await POST(request(payload()));
  assert.equal(stale.status, 200);
  assert.deepEqual(await stale.json(), { ok: true, ignored: true, stale: true });
  assert.equal(records.length, 0);

  const recent = payload() as { pull_request: Record<string, unknown> };
  recent.pull_request.merged_at = new Date(Date.parse(repoAccess.get(123)!.updated_at!) + 60_000).toISOString();
  const recorded = await POST(request(recent));
  assert.equal(recorded.status, 200);
  assert.equal(records.length, 1);
});

test("GitHub public event opens repository contributions after private-to-public change", async () => {
  await POST(request({ action: "privatized", repository: { id: 123, full_name: "bettercallzaal/sparkz", updated_at: "2026-11-30T18:00:00Z" } }, { event: "repository" }));
  const response = await POST(request({ repository: { id: 123, full_name: "bettercallzaal/sparkz", updated_at: "2026-12-01T10:00:00Z" }, sender: { login: "owner" } }, { event: "public" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, publicized: true });
  assert.equal(repoAccess.get(123)?.revoked, false);
  assert.equal(repoAccess.get(123)?.updated_at, "2026-12-01T10:00:00.000Z");
});

test("repository lifecycle events are idempotent and an older privatization cannot undo republication", async () => {
  await POST(request({ action: "privatized", repository: { id: 123, full_name: "bettercallzaal/sparkz" } }, { event: "repository" }));
  const openedAt = "2026-12-01T10:00:00.000Z";
  await POST(request({ action: "publicized", repository: { id: 123, full_name: "bettercallzaal/sparkz", updated_at: openedAt } }, { event: "repository" }));
  await POST(request({ action: "publicized", repository: { id: 123, full_name: "bettercallzaal/sparkz", updated_at: "2026-12-01T11:00:00Z" } }, { event: "repository" }));
  assert.equal(repoAccess.get(123)?.updated_at, openedAt);

  const delayed = await POST(request({ action: "privatized", repository: { id: 123, full_name: "bettercallzaal/sparkz", updated_at: "2026-11-30T19:00:00Z" } }, { event: "repository" }));
  assert.deepEqual(await delayed.json(), { ok: true, ignored: true, stale: true });
  assert.equal(repoAccess.get(123)?.revoked, false);
  assert.equal(repoAccess.get(123)?.updated_at, openedAt);
});

test("a delayed public pull request delivery cannot restore a revoked repository", async () => {
  const revoke = await POST(request({ action: "deleted", repository: { id: 123, full_name: "bettercallzaal/sparkz" } }, { event: "repository" }));
  assert.equal(revoke.status, 200);
  const delayed = await POST(request(payload()));
  assert.equal(delayed.status, 200);
  assert.deepEqual(await delayed.json(), { ok: true, ignored: true, revoked: true });
  assert.equal(records.length, 0);
});

test("a delivery that finishes after revocation remains hidden by the public read filter", async () => {
  repoAccess.set(123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: false });
  revokeDuringAgentInsert = true;
  const response = await POST(request(payload()));
  assert.equal(response.status, 200);
  assert.equal(records.length, 1); // reproduces the in-flight write after cleanup
  assert.equal(isRepositoryContributionRevoked({ repo_id: records[0].repo_id as number, repo: records[0].repo as string }, [repoAccess.get(123)!]), true);
});

test("a surviving pre-republication row stays hidden after the repository is public again", async () => {
  repoAccess.set(123, { repo_id: 123, repo: "bettercallzaal/sparkz", revoked: true, updated_at: "2026-11-30T17:30:00Z" });
  records.push({ repo: "github-repo:123", repo_id: 123, merged_at: "2026-11-30T17:00:00Z", pr_number: 12 });
  const publicized = await POST(request({ action: "publicized", repository: { id: 123, full_name: "bettercallzaal/sparkz" } }, { event: "repository" }));
  assert.equal(publicized.status, 200);
  const access = repoAccess.get(123)!;
  assert.equal(isRepositoryContributionRevoked(records[0] as { repo_id: number; repo: string }, access.revoked ? [access] : []), false);
  assert.equal(isContributionAfterRepublication(records[0] as { repo_id: number; repo: string; merged_at: string }, [access]), false);
});

test("repository name reuse creates distinct contribution identities and revoking one ID preserves the other", async () => {
  await POST(request(payload(), { deliveryId: "delivery-123" }));
  const reusedName = payload() as { repository: Record<string, unknown> };
  reusedName.repository.id = 456;
  await POST(request(reusedName, { deliveryId: "delivery-456" }));
  assert.deepEqual(records.map((record) => record.repo), ["github-repo:123", "github-repo:456"]);
  await POST(request({ action: "deleted", repository: { id: 123, full_name: "bettercallzaal/sparkz" } }, { event: "repository" }));
  assert.deepEqual(records.map((record) => record.repo), ["github-repo:456"]);
});

test("repository events with a bad signature cannot revoke contribution records", async () => {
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

test("Non-code work from the PR body is stored on the contribution", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator: zaal-dev\nContribution type: ai\nNon-code work: Wrote the onboarding guide\nAgent: Claude Code";
  await POST(request(value));
  assert.equal(records[0].non_code_work, "Wrote the onboarding guide");
});

test("a delivery with a missing delivery id is rejected before any private-repository cleanup", async () => {
  const value = payload() as { repository: Record<string, unknown> };
  value.repository.visibility = "private";
  const response = await POST(request(value, { deliveryId: null }));
  assert.equal(response.status, 400);
  assert.equal(deleteAttempts.length, 0);
});

