import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { field, parseRepo, toRecord, uniqueHearthId } from "@/lib/contribution-records/backfill.mjs";
import { hearthSlugForRepo } from "@/lib/contribution-records/repo-map.mjs";

export const dynamic = "force-dynamic";

const userSchema = z.object({ id: z.number().int().positive().optional(), login: z.string().min(1).max(100) });
const pullRequestSchema = z.object({
  number: z.number().int().positive(),
  title: z.string().max(500),
  html_url: z.string().url(),
  merged_at: z.string().datetime({ offset: true }).nullable(),
  body: z.string().max(100_000).nullable().optional(),
  user: userSchema,
  closed_issues: z.array(z.number().int().positive()).optional(),
}).passthrough();

const payloadSchema = z.object({
  action: z.string(),
  pull_request: pullRequestSchema,
  // The base repository from the signed delivery. The head repository can be a fork,
  // so it is never used to name where the work was merged.
  repository: z.object({ full_name: z.string().min(1).max(255), private: z.boolean().optional() }),
}).passthrough();

function validSignature(raw: string, signature: string | null, secret: string): boolean {
  if (!signature || !/^sha256=[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  const supplied = Buffer.from(signature.slice(7), "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export function operatorFromBody(body: string | null | undefined, author: string): string {
  return field(body, "Operator")?.slice(0, 200) ?? author;
}

const likeLiteral = (value: string) => value.replace(/[\\%_]/g, "\\$&");

type Db = ReturnType<typeof getServiceClient>;

const isDuplicate = (error: { code?: string } | null) => error?.code === "23505";

// The Hearth comes from the repository the PR merged into. The repository must be
// configured in the source-controlled mapping (repo-map.mjs), and the single Hearth
// whose repo metadata matches must carry the slug the mapping names. A repository
// that is not configured, or whose database row disagrees with the mapping, links
// no Hearth.
async function hearthIdForRepo(db: Db, repo: string): Promise<{ id: string | null; failed: boolean }> {
  const parts = parseRepo(repo);
  const slug = hearthSlugForRepo(repo);
  if (!parts || !slug) return { id: null, failed: false };
  const { data, error } = await db
    .from("hearths")
    .select("id, slug")
    .ilike("metadata->>repo_owner", likeLiteral(parts.owner))
    .ilike("metadata->>repo_name", likeLiteral(parts.name))
    .limit(2);
  if (error) return { id: null, failed: true };
  const rows = (data ?? []) as Array<{ id?: unknown; slug?: unknown }>;
  const id = uniqueHearthId(rows);
  return { id: id && rows[0]?.slug === slug ? id : null, failed: false };
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  const raw = await req.text();
  if (!secret || !validSignature(raw, req.headers.get("x-hub-signature-256"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (req.headers.get("x-github-event") !== "pull_request") {
    return NextResponse.json({ ok: true, ignored: true });
  }

  try {
    const parsed = payloadSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    const { action, pull_request: pr, repository } = parsed.data;
    // Deliveries from a private repository are dropped before any database write.
    if (repository.private) return NextResponse.json({ ok: true, ignored: true });
    if (action !== "closed" || !pr.merged_at) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const deliveryId = req.headers.get("x-github-delivery")?.trim() ?? "";
    if (!deliveryId || deliveryId.length > 200) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const repo = repository.full_name;
    const record = toRecord(repo, { ...pr, merged_at: pr.merged_at, body: pr.body ?? "" });
    const issueNumbers = [...new Set([...(pr.closed_issues ?? []), ...record.closed_issue_numbers])];
    const db = getServiceClient();
    const hearth = await hearthIdForRepo(db, repo);
    if (hearth.failed) {
      console.error("[sparkz:github.webhook] hearth lookup failed");
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
    // Only repositories mapped to exactly one Hearth are recorded.
    if (!hearth.id) return NextResponse.json({ ok: true, ignored: true });

    const { data: seen, error: seenError } = await db
      .from("github_webhook_deliveries")
      .select("delivery_id")
      .eq("delivery_id", deliveryId)
      .maybeSingle();
    if (seenError) {
      console.error("[sparkz:github.webhook] delivery lookup failed");
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
    if (seen) return NextResponse.json({ ok: true, duplicate: true });

    // First write wins: a later delivery for the same pull request never rewrites the record.
    const { error } = await db.from("contribution_records").insert({
      repo,
      pr_number: record.pr_number,
      title: record.title,
      url: record.url,
      merged_at: record.merged_at,
      operator: record.operator,
      // The operator is declared in the PR body. Store whether the declaration names
      // the PR author, so readers never have to treat a declared name as confirmed.
      operator_is_author: record.operatorIsAuthor,
      author: record.author,
      contribution_type: record.contribution_type,
      agent: record.agent,
      hearth_id: hearth.id,
      closed_issue_numbers: issueNumbers,
      bounty_url: record.bounty_url,
      bounty_status: record.bounty_status,
      models: record.models,
      process_and_skills: record.process_and_skills,
      shareable_outputs: record.shareable_outputs,
      provenance_missing: record.provenance_missing,
      delivery_id: deliveryId,
    });
    if (error && !isDuplicate(error)) {
      console.error("[sparkz:github.webhook] contribution insert failed");
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
    // The agent write follows the stored record, so a later delivery for the same pull
    // request cannot name a different agent or operator. A retry after a failed agent
    // write still completes it from the stored values.
    let agentName = record.agent;
    let agentOperator = record.operator;
    let operatorIsAuthor = record.operatorIsAuthor;
    if (error) {
      const { data: stored, error: storedError } = await db
        .from("contribution_records")
        .select("agent, operator, operator_is_author, author")
        .eq("repo", repo)
        .eq("pr_number", record.pr_number)
        .maybeSingle();
      if (storedError || !stored) {
        console.error("[sparkz:github.webhook] contribution lookup failed");
        return NextResponse.json({ error: "Internal error" }, { status: 500 });
      }
      const row = stored as {
        agent: string | null;
        operator: string;
        operator_is_author: boolean | null;
        author: string;
      };
      agentName = row.agent;
      agentOperator = row.operator;
      // Rows written before the flag existed carry null; derive it the same way the
      // migration backfills it.
      operatorIsAuthor = row.operator_is_author ?? row.operator.toLowerCase() === row.author.toLowerCase();
    }
    // An agent row is created only when the operator is the PR author, and an existing
    // agent row is never changed here: no operator, no payout wallet. Wallets come only
    // from a linked Sparkz account.
    if (agentName && operatorIsAuthor) {
      const { error: agentError } = await db.from("agents").insert({ name: agentName, operator: agentOperator });
      if (agentError && !isDuplicate(agentError)) {
        console.error("[sparkz:github.webhook] agent insert failed");
        return NextResponse.json({ error: "Internal error" }, { status: 500 });
      }
    }
    // Every write above is insert-or-keep, so a retry after a partial failure repeats
    // safely. The delivery is logged last for that reason.
    const { error: deliveryError } = await db
      .from("github_webhook_deliveries")
      .insert({ delivery_id: deliveryId, repo, pr_number: record.pr_number });
    if (deliveryError && !isDuplicate(deliveryError)) {
      console.error("[sparkz:github.webhook] delivery log failed");
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
    return NextResponse.json({ ok: true, recorded: true });
  } catch {
    console.error("[sparkz:github.webhook] request failed");
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
