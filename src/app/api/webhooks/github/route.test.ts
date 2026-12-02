import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { isContributionAfterRepublication, isRepositoryContributionRevoked } from "@/lib/fractal-latest";
import { POST, operatorFromBody } from "./route";

const SECRET = "test-webhook-secret";
const savedSecret = process.env.GITHUB_WEBHOOK_SECRET;
let records: Record<string, unknown>[];
let agents: Record<string, unknown>[];
let upsertAttempts = 0;
let agentUpsertError = false;
let revokeDuringAgentUpsert = false;
let deleteAttempts: { table: string; column: string; value: unknown }[];
let repoAccess = new Map<number, { repo_id: number; repo: string; revoked: boolean; updated_at?: string }>();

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
    select: (_columns: string) => ({
      eq: (_column: string, id: unknown) => ({
        maybeSingle: () => Promise.resolve({ data: repoAccess.get(Number(id)) ?? null, error: null }),
      }),
    }),
    insert: async () => ({ data: null, error: null }),
    upsert: (row: Record<string, unknown>, options: { onConflict?: string; ignoreDuplicates?: boolean }) => {
      if (table === "repository_contribution_access") {
        const id = Number(row.repo_id);
        if (options.ignoreDuplicates && repoAccess.has(id)) return Promise.resolve({ data: null, error: null });
        repoAccess.set(id, {
          repo_id: id,
          repo: String(row.repo),
          revoked: Boolean(row.revoked ?? repoAccess.get(id)?.revoked),
          updated_at: String(row.updated_at ?? repoAccess.get(id)?.updated_at ?? ""),
        });
        return Promise.resolve({ data: null, error: null });
      }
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
        if (revokeDuringAgentUpsert) {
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
      body: "Operator: Zaal\nContribution type: ai\nAgent: Claude Code\nIssue closed: #45\nBounty link: https://poidh.xyz/bounty/1",
      user: { login: "codex-bot" },
      head: { repo: { full_name: "bettercallzaal/sparkz" } },
    },
    ...overrides,
  };
}

function request(body: unknown, options: { signature?: string; event?: string } = {}) {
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
  revokeDuringAgentUpsert = false;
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

test("merged delivery upserts the contribution record and redelivery remains one record", async () => {
  const req = request(payload());
  const first = await POST(req);
  const second = await POST(request(payload()));
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(records.length, 1);
  assert.equal(upsertAttempts, 4); // record and agent each upsert on both deliveries
  assert.equal(records[0].repo, "github-repo:123");
  assert.equal(records[0].repo_visibility, "public");
  assert.equal(records[0].pr_number, 12);
  assert.equal(records[0].operator, "Zaal");
  assert.deepEqual(records[0].closed_issue_numbers, [45]);
  assert.equal(records[0].bounty_status, "unfunded");
  assert.equal(records[0].delivery_id, "delivery-test-001");
  assert.deepEqual(agents, [{ name: "Claude Code", operator: "Zaal", updated_at: agents[0].updated_at }]);
});

test("an older merge delivered after the first public delivery is recorded", async () => {
  const newer = payload() as { pull_request: Record<string, unknown> };
  const older = payload() as { pull_request: Record<string, unknown> };
  newer.pull_request.merged_at = "2026-11-30T18:00:00Z";
  older.pull_request.number = 11;
  older.pull_request.merged_at = "2026-11-30T17:00:00Z";
  await POST(request(newer));
  const response = await POST(request(older));
  assert.equal(response.status, 200);
  assert.equal(records.length, 2);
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
  assert.deepEqual(deleteAttempts, [
    { table: "contribution_records", column: "repo_id", value: 123 },
    { table: "contribution_records", column: "repo+repo_id", value: ["bettercallzaal/sparkz", null] },
  ]);
  assert.equal(agents.length, 1);
});

test("PR body payout wallet claims are not accepted as verified agent wallet updates", async () => {
  const value = payload() as { pull_request: Record<string, unknown> };
  value.pull_request.body = "Operator: Zaal\nContribution type: ai\nAgent: Claude Code\nPayout wallet: 0x1234";
  await POST(request(value));
  assert.equal(agents[0].payout_wallet, undefined);
});

test("repository privatized and deleted events revoke by immutable id", async () => {
  await POST(request(payload()));
  const repositoryEvent = (action: string) => ({
    action,
    repository: { id: 123, full_name: "bettercallzaal/sparkz" },
  });

  const privatized = await POST(request(repositoryEvent("privatized"), { event: "repository" }));
  assert.equal(privatized.status, 200);
  assert.deepEqual(await privatized.json(), { ok: true, revoked: true, action: "privatized" });
  assert.equal(records.length, 0);
  assert.equal(repoAccess.get(123)?.revoked, true);
  assert.equal(deleteAttempts[0].column, "repo_id");

  await POST(request(payload()));
  const deleted = await POST(request(repositoryEvent("deleted"), { event: "repository" }));
  assert.equal(deleted.status, 200);
  assert.equal(records.length, 0);
});

test("rename backfills owner-qualified legacy rows so later privatization removes them", async () => {
  records.push({ repo: "bettercallzaal/sparkz", repo_id: null, pr_number: 7, title: "Legacy" });
  const renamed = await POST(request({
    action: "renamed",
    repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed" },
    changes: { repository: { name: { from: "sparkz" } } },
  }, { event: "repository" }));
  assert.equal(renamed.status, 200);
  assert.deepEqual(records, [{ repo: "bettercallzaal/sparkz-renamed", repo_id: 123, pr_number: 7, title: "Legacy" }]);
  assert.equal(repoAccess.get(123)?.updated_at, new Date(0).toISOString());
  const revoked = await POST(request({ action: "privatized", repository: { id: 123, full_name: "bettercallzaal/sparkz-renamed" } }, { event: "repository" }));
  assert.equal(revoked.status, 200);
  assert.equal(records.length, 0);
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
  revokeDuringAgentUpsert = true;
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
  await POST(request(payload()));
  const reusedName = payload() as { repository: Record<string, unknown> };
  reusedName.repository.id = 456;
  await POST(request(reusedName));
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
  const response = await POST(request({ action: "created", repository: { full_name: "bettercallzaal/sparkz" } }, { event: "repository" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, ignored: true });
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
