import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const userSchema = z.object({ login: z.string().min(1).max(100) });
const pullRequestSchema = z.object({
  number: z.number().int().positive(),
  title: z.string().max(500),
  html_url: z.string().url(),
  merged_at: z.string().datetime({ offset: true }).nullable(),
  body: z.string().max(100_000).nullable().optional(),
  user: userSchema,
  head: z.object({ repo: z.object({ full_name: z.string().min(1).max(255) }).nullable() }),
  closed_issues: z.array(z.number().int().positive()).optional(),
}).passthrough();

const payloadSchema = z.object({
  action: z.string(),
  pull_request: pullRequestSchema,
  repository: z.object({ full_name: z.string().min(1).max(255), private: z.boolean() }),
}).passthrough();

function validSignature(raw: string, signature: string | null, secret: string): boolean {
  if (!signature || !/^sha256=[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  const supplied = Buffer.from(signature.slice(7), "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export function operatorFromBody(body: string | null | undefined, author: string): string {
  // [\t ] not \s: an empty "Operator:" line must stay empty, not swallow the next field.
  const value = body?.match(/^[\t ]*Operator[\t ]*:[\t ]*([^\r\n]*)/im)?.[1]?.trim();
  return value ? value.slice(0, 200) : author;
}

function hasOperatorProvenance(body: string): boolean {
  const value = body.match(/^[\t ]*Operator[\t ]*:[\t ]*([^\r\n]*)/im)?.[1]?.trim();
  return Boolean(value);
}

function line(body: string | null | undefined, label: string): string | null {
  const match = body?.match(new RegExp(`^[\\t ]*${label}[\\t ]*:[\\t ]*([^\\r\\n]*)`, "im"));
  const value = match?.[1]?.trim();
  return value && !/^none$/i.test(value) ? value.slice(0, 2000) : null;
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
    // New deliveries whose target repository is marked private are dropped before any database write.
    if (repository.private) return NextResponse.json({ ok: true, ignored: true });
    if (action !== "closed" || !pr.merged_at) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const body = pr.body ?? "";
    // Operator and agent names come from the public PR body; only operator falls
    // back to the GitHub author. Neither value is verified identity. This privacy
    // guard applies to new webhook deliveries only and does not remove older records.
    const operator = operatorFromBody(body, pr.user.login);
    const agent = line(body, "Agent");
    const issueText = line(body, "Issue closed");
    const issueNumbers = [...new Set([
      ...(pr.closed_issues ?? []),
      ...[...(issueText ?? "").matchAll(/(?:#|issues?\/)\s*(\d+)/gi)].map((m) => Number(m[1])),
    ])];
    const bountyUrl = line(body, "Bounty link");
    const bountyStatusText = line(body, "Bounty status");
    const repo = repository?.full_name ?? pr.head.repo?.full_name;
    if (!repo) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    const rawHearthId = line(body, "Hearth ID");
    const hearthId = rawHearthId && z.string().uuid().safeParse(rawHearthId).success ? rawHearthId : null;
    const rawContributionType = line(body, "Contribution type")?.toLowerCase();
    const contributionType = ["human", "ai", "mixed"].includes(rawContributionType ?? "")
      ? rawContributionType
      : null;

    const { error } = await getServiceClient().from("contribution_records").upsert({
      repo,
      pr_number: pr.number,
      title: pr.title,
      url: pr.html_url,
      merged_at: pr.merged_at,
      operator,
      author: pr.user.login,
      contribution_type: contributionType,
      agent,
      hearth_id: hearthId,
      closed_issue_numbers: issueNumbers,
      bounty_url: bountyUrl,
      bounty_status: bountyUrl ? (/^paid$/i.test(bountyStatusText ?? "") ? "paid" : "unfunded") : null,
      models: line(body, "Models"),
      process_and_skills: line(body, "Skills and process"),
      shareable_outputs: line(body, "Shareable outputs"),
      // Falling back to the GitHub author gives us a usable operator value, but does not
      // turn a blank PR field into verified provenance.
      provenance_missing: !hasOperatorProvenance(body) || !contributionType,
      delivery_id: req.headers.get("x-github-delivery"),
    }, { onConflict: "repo,pr_number" });
    if (error) {
      console.error("[sparkz:github.webhook] contribution upsert failed");
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
    if (agent) {
      // A wallet in a public PR body is not proof that the named operator owns it.
      // Do not write payout_wallet until ownership can be verified against a linked account.
      // The operator value is a label from the PR body (or author fallback), not verified identity.
      const { error: agentError } = await getServiceClient().from("agents").upsert({
        name: agent,
        operator,
        updated_at: new Date().toISOString(),
      }, { onConflict: "operator,name" });
      if (agentError) {
        console.error("[sparkz:github.webhook] agent upsert failed");
        return NextResponse.json({ error: "Internal error" }, { status: 500 });
      }
    }
    return NextResponse.json({ ok: true, recorded: true });
  } catch {
    console.error("[sparkz:github.webhook] request failed");
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
