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
  repository: z.object({
    id: z.number().int().positive(),
    full_name: z.string().min(1).max(255),
    visibility: z.enum(["public", "private", "internal"]),
    updated_at: z.string().datetime({ offset: true }),
  }),
}).passthrough();

const repositoryEventSchema = z.object({
  action: z.enum(["publicized", "privatized", "deleted", "renamed"]),
  repository: z.object({
    id: z.number().int().positive(),
    full_name: z.string().min(1).max(255),
    updated_at: z.string().datetime({ offset: true }),
  }),
  changes: z.object({ repository: z.object({ name: z.object({ from: z.string().min(1).max(255) }).optional() }).optional() }).optional(),
}).passthrough();

function validSignature(raw: string, signature: string | null, secret: string): boolean {
  if (!signature || !/^sha256=[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  const supplied = Buffer.from(signature.slice(7), "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export function operatorFromBody(body: string | null | undefined, author: string): string {
  return line(body, "Operator")?.slice(0, 200) ?? author;
}

function line(body: string | null | undefined, label: string): string | null {
  // Horizontal whitespace only: \s can cross a newline and consume the next field.
  const match = body?.match(new RegExp(`^[\\t ]*${label}[\\t ]*:[\\t ]*(.*?)[\\t ]*$`, "im"));
  const value = match?.[1]?.trim();
  return value && !/^none$/i.test(value) ? value.slice(0, 2000) : null;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  const raw = await req.text();
  if (!secret || !validSignature(raw, req.headers.get("x-hub-signature-256"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const event = req.headers.get("x-github-event");
  if (event === "repository" || event === "public") {
    try {
      const received: unknown = JSON.parse(raw);
      // GitHub sends republication as its own `public` event, without an action.
      const body = event === "public" && received && typeof received === "object"
        ? { ...received, action: "publicized" }
        : received;
      // Repository rename deliveries backfill the immutable ID and current name; unrelated actions are ignored.
      const act = (body as { action?: unknown } | null)?.action;
      if (act !== "publicized" && act !== "privatized" && act !== "deleted" && act !== "renamed") return NextResponse.json({ ok: true, ignored: true });
      const parsed = repositoryEventSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
      const { action, repository } = parsed.data;
      const db = getServiceClient();
      const eventTime = new Date(repository.updated_at).toISOString();
      if (action === "renamed") {
        const previousName = parsed.data.changes?.repository?.name?.from;
        if (previousName) {
          // GitHub sends only the old bare name; legacy rows store owner/repo.
          const previousRepo = `${repository.full_name.split("/")[0]}/${previousName}`;
          const { error } = await db.from("contribution_records").update({ repo: repository.full_name, repo_id: repository.id })
            .eq("repo", previousRepo).is("repo_id", null);
          if (error) return NextResponse.json({ error: "Internal error" }, { status: 500 });
        }
        const { data: existing, error: readError } = await db.from("repository_contribution_access")
          .select("revoked,updated_at").eq("repo_id", repository.id).maybeSingle();
        if (readError) return NextResponse.json({ error: "Internal error" }, { status: 500 });
        if (existing) {
          const { error } = await db.from("repository_contribution_access").update({ repo: repository.full_name }).eq("repo_id", repository.id);
          if (error) return NextResponse.json({ error: "Internal error" }, { status: 500 });
        } else {
          const { error } = await db.from("repository_contribution_access").upsert({
            repo_id: repository.id,
            repo: repository.full_name,
            updated_at: new Date(0).toISOString(),
          }, { onConflict: "repo_id", ignoreDuplicates: true });
          if (error) return NextResponse.json({ error: "Internal error" }, { status: 500 });
        }
        return NextResponse.json({ ok: true, renamed: true });
      }
      if (action === "publicized") {
        const { data: existing, error: readError } = await db.from("repository_contribution_access")
          .select("revoked,updated_at").eq("repo_id", repository.id).maybeSingle();
        if (readError) return NextResponse.json({ error: "Internal error" }, { status: 500 });
        if (existing && (!existing.revoked || Date.parse(String(existing.updated_at)) >= Date.parse(eventTime))) {
          return NextResponse.json({ ok: true, ignored: true, stale: true });
        }
        const { error } = existing
          ? await db.from("repository_contribution_access").update({ repo: repository.full_name, revoked: false, updated_at: eventTime }).eq("repo_id", repository.id).lt("updated_at", eventTime)
          : await db.from("repository_contribution_access").upsert({ repo_id: repository.id, repo: repository.full_name, revoked: false, updated_at: eventTime }, { onConflict: "repo_id", ignoreDuplicates: true });
        if (error) return NextResponse.json({ error: "Internal error" }, { status: 500 });
        return NextResponse.json({ ok: true, publicized: true });
      }
      const { data: existing, error: readError } = await db.from("repository_contribution_access")
        .select("revoked,updated_at").eq("repo_id", repository.id).maybeSingle();
      if (readError) return NextResponse.json({ error: "Internal error" }, { status: 500 });
      if (existing && Date.parse(String(existing.updated_at)) >= Date.parse(eventTime)) {
        return NextResponse.json({ ok: true, ignored: true, stale: true });
      }
      const { error: stateError } = existing
        ? await db.from("repository_contribution_access").update({ repo: repository.full_name, revoked: true, updated_at: eventTime }).eq("repo_id", repository.id).lt("updated_at", eventTime)
        : await db.from("repository_contribution_access").upsert({ repo_id: repository.id, repo: repository.full_name, revoked: true, updated_at: eventTime }, { onConflict: "repo_id", ignoreDuplicates: true });
      if (stateError) return NextResponse.json({ error: "Internal error" }, { status: 500 });
      const { error: idDeleteError } = await db.from("contribution_records").delete().eq("repo_id", repository.id);
      const { error: legacyDeleteError } = await db.from("contribution_records").delete()
        .eq("repo", repository.full_name).is("repo_id", null);
      if (idDeleteError || legacyDeleteError) {
        console.error("[sparkz:github.webhook] repository contribution revocation failed");
        return NextResponse.json({ error: "Internal error" }, { status: 500 });
      }
      return NextResponse.json({ ok: true, revoked: true, action });
    } catch {
      console.error("[sparkz:github.webhook] request failed");
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
  }
  if (event !== "pull_request") {
    return NextResponse.json({ ok: true, ignored: true });
  }

  try {
    const parsed = payloadSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    const { action, pull_request: pr, repository } = parsed.data;
    if (action !== "closed" || !pr.merged_at) {
      return NextResponse.json({ ok: true, ignored: true });
    }
    // A private delivery can contain project metadata in fields beyond the PR body.
    // Remove any prior public row while the repository is still known by this name,
    // but never persist private PR details.
    const db = getServiceClient();
    if (repository.visibility !== "public") {
      const { data: existing, error: readError } = await db.from("repository_contribution_access")
        .select("revoked,updated_at").eq("repo_id", repository.id).maybeSingle();
      if (readError) return NextResponse.json({ error: "Internal error" }, { status: 500 });
      if (existing && Date.parse(String(existing.updated_at)) > Date.parse(pr.merged_at)) {
        return NextResponse.json({ ok: true, ignored: true, stale: true });
      }
      const { error: stateError } = existing
        ? await db.from("repository_contribution_access").update({ repo: repository.full_name, revoked: true, updated_at: pr.merged_at }).eq("repo_id", repository.id).lt("updated_at", pr.merged_at)
        : await db.from("repository_contribution_access").upsert({ repo_id: repository.id, repo: repository.full_name, revoked: true, updated_at: pr.merged_at }, { onConflict: "repo_id", ignoreDuplicates: true });
      if (stateError) return NextResponse.json({ error: "Internal error" }, { status: 500 });
      const { error: idDeleteError } = await db.from("contribution_records").delete().eq("repo_id", repository.id);
      const { error: legacyDeleteError } = await db.from("contribution_records").delete()
        .eq("repo", repository.full_name).is("repo_id", null);
      if (idDeleteError || legacyDeleteError) {
        console.error("[sparkz:github.webhook] private repository contribution revocation failed");
        return NextResponse.json({ error: "Internal error" }, { status: 500 });
      }
      return NextResponse.json({ ok: true, ignored: true, revoked: true });
    }
    const { error: stateInsertError } = await db.from("repository_contribution_access")
      .upsert({
        repo_id: repository.id,
        repo: repository.full_name,
        // Initial state is not a republication cutoff. Only a publicized event
        // advances updated_at, so delayed first-public deliveries remain eligible.
        updated_at: new Date(0).toISOString(),
      }, { onConflict: "repo_id", ignoreDuplicates: true });
    if (stateInsertError) return NextResponse.json({ error: "Internal error" }, { status: 500 });
    const { data: access, error: accessError } = await db.from("repository_contribution_access")
      .select("revoked,updated_at").eq("repo_id", repository.id).maybeSingle();
    if (accessError) return NextResponse.json({ error: "Internal error" }, { status: 500 });
    if (access?.revoked) return NextResponse.json({ ok: true, ignored: true, revoked: true });
    // A publicized event opens the gate only to merges made after republication.
    if (access?.updated_at && Date.parse(pr.merged_at) <= Date.parse(String(access.updated_at))) {
      return NextResponse.json({ ok: true, ignored: true, stale: true });
    }
    // Private PR descriptions can contain project or operator information. Keep only
    // public PR descriptions; this branch is reached only for public repositories.
    const body = pr.body ?? "";
    const operator = operatorFromBody(body, pr.user.login);
    const operatorProvided = Boolean(line(body, "Operator"));
    const agent = line(body, "Agent");
    const issueText = line(body, "Issue closed");
    const issueNumbers = [...new Set([
      ...(pr.closed_issues ?? []),
      ...[...(issueText ?? "").matchAll(/(?:#|issues?\/)\s*(\d+)/gi)].map((m) => Number(m[1])),
    ])];
    const bountyUrl = line(body, "Bounty link");
    const bountyStatusText = line(body, "Bounty status");
    const repo = repository.full_name;
    const rawHearthId = line(body, "Hearth ID");
    const hearthId = rawHearthId && z.string().uuid().safeParse(rawHearthId).success ? rawHearthId : null;
    const rawContributionType = line(body, "Contribution type")?.toLowerCase();
    const contributionType = ["human", "ai", "mixed"].includes(rawContributionType ?? "")
      ? rawContributionType
      : null;

    const payoutWallet = line(body, "Payout wallet");

    // Migration 0013 must be applied before agent-bearing deliveries: its composite
    // unique constraint is required by this conflict target. Upsert the agent first
    // so a missing prerequisite cannot leave a contribution saved after a 500.
    if (agent) {
      const { error: agentError } = await getServiceClient().from("agents").upsert({
        name: agent,
        operator,
        ...(payoutWallet ? { payout_wallet: payoutWallet } : {}),
        updated_at: new Date().toISOString(),
      }, { onConflict: "name,operator" });
      if (agentError) {
        console.error("[sparkz:github.webhook] agent upsert failed; check migration 0013");
        return NextResponse.json({ error: "Internal error" }, { status: 500 });
      }
    }

    const { error } = await getServiceClient().from("contribution_records").upsert({
      // Keep the unique key stable across renames and distinguish repositories that
      // reuse a name. `repo` is an internal identity key for these webhook records.
      repo: `github-repo:${repository.id}`,
      repo_id: repository.id,
      repo_visibility: repository.visibility,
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
      non_code_work: line(body, "Non-code work"),
      provenance_missing: !operatorProvided || !contributionType,
      delivery_id: req.headers.get("x-github-delivery"),
    }, { onConflict: "repo,pr_number" });
    if (error) {
      console.error("[sparkz:github.webhook] contribution upsert failed");
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
    return NextResponse.json({ ok: true, recorded: true });
  } catch {
    console.error("[sparkz:github.webhook] request failed");
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
