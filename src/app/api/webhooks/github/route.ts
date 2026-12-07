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
  repository: z.object({ full_name: z.string().min(1).max(255) }),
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

    // One transaction (migration 0026): the delivery log, the contribution record,
    // and the agent row are written together or not at all. A redelivery of a handled
    // delivery is a no-op; a delivery that fails rolls back in full, so GitHub's
    // redelivery retries it whole. First write wins for the record, and the agent
    // write follows the stored record. The operator is declared in the PR body;
    // operator_is_author records whether the declaration names the PR author.
    const { data, error } = await db.rpc("record_github_delivery", {
      p_delivery_id: deliveryId,
      p_repo: repo,
      p_pr_number: record.pr_number,
      p_title: record.title,
      p_url: record.url,
      p_merged_at: record.merged_at,
      p_operator: record.operator,
      p_operator_is_author: record.operatorIsAuthor,
      p_author: record.author,
      p_contribution_type: record.contribution_type,
      p_agent: record.agent,
      p_hearth_id: hearth.id,
      p_closed_issue_numbers: issueNumbers,
      p_bounty_url: record.bounty_url,
      p_bounty_status: record.bounty_status,
      p_models: record.models,
      p_process_and_skills: record.process_and_skills,
      p_shareable_outputs: record.shareable_outputs,
      p_provenance_missing: record.provenance_missing,
    });
    if (error) {
      console.error("[sparkz:github.webhook] delivery record failed");
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
    const status = (data as Array<{ status?: unknown }> | null)?.[0]?.status;
    if (status === "duplicate") return NextResponse.json({ ok: true, duplicate: true });
    if (status !== "recorded") {
      console.error("[sparkz:github.webhook] delivery record returned no status");
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
    return NextResponse.json({ ok: true, recorded: true });
  } catch {
    console.error("[sparkz:github.webhook] request failed");
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
