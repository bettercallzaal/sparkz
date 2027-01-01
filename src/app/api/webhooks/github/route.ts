import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { canonicalRepoKey, field, parseRepo, toRecord, uniqueHearthId } from "@/lib/contribution-records/backfill.mjs";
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
    visibility: z.enum(["public", "private", "internal"]).optional(),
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
        // A rename never opens access: only a confirmed public repository starts open.
        // A private, internal or unstated visibility starts revoked.
        const confirmedPublic = repository.visibility === "public";
        if (!existing) {
          // Insert only when absent. A row written concurrently is kept here and handled by
          // the update below, so this insert can never reopen it or move its updated_at back.
          const { error } = await db.from("repository_contribution_access").upsert({
            repo_id: repository.id,
            repo: repository.full_name,
            revoked: !confirmedPublic,
            updated_at: new Date(0).toISOString(),
          }, { onConflict: "repo_id", ignoreDuplicates: true });
          if (error) return NextResponse.json({ error: "Internal error" }, { status: 500 });
        }
        // Runs on every rename, so an existing row, a row just inserted and a row inserted
        // concurrently all end revoked unless the repository is confirmed public. A public
        // rename only renames: it never sets revoked false. updated_at is left unchanged.
        const { error: renameError } = await db.from("repository_contribution_access")
          .update(confirmedPublic ? { repo: repository.full_name } : { repo: repository.full_name, revoked: true })
          .eq("repo_id", repository.id);
        if (renameError) return NextResponse.json({ error: "Internal error" }, { status: 500 });
        if (!confirmedPublic) {
          // Delete by repo_id only. This repository's legacy rows under the previous name were
          // re-keyed to its id above. Rows with no id under the NEW name may belong to an
          // earlier holder of that name, so a rename never deletes by name.
          const { error: idDeleteError } = await db.from("contribution_records").delete().eq("repo_id", repository.id);
          if (idDeleteError) {
            console.error("[sparkz:github.webhook] repository contribution revocation failed");
            return NextResponse.json({ error: "Internal error" }, { status: 500 });
          }
          return NextResponse.json({ ok: true, renamed: true, revoked: true });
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
        // No ignoreDuplicates: a row inserted concurrently is revoked too, never left open.
        : await db.from("repository_contribution_access").upsert({ repo_id: repository.id, repo: repository.full_name, revoked: true, updated_at: eventTime }, { onConflict: "repo_id" });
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

    const deliveryId = req.headers.get("x-github-delivery")?.trim() ?? "";
    if (!deliveryId || deliveryId.length > 200) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const repo = repository.full_name;
    const db = getServiceClient();
    // A private delivery can contain project metadata in fields beyond the PR body.
    // Remove any prior public row while the repository is still known by this name,
    // but never persist private PR details.
    if (repository.visibility !== "public") {
      const { data: existing, error: readError } = await db.from("repository_contribution_access")
        .select("revoked,updated_at").eq("repo_id", repository.id).maybeSingle();
      if (readError) return NextResponse.json({ error: "Internal error" }, { status: 500 });
      // A private delivery always revokes, whatever the timestamps. The timestamp only
      // decides whether updated_at moves forward; it is never lowered, so an older
      // delivery cannot let a stale publicized event reopen the repository.
      const newer = !existing || Date.parse(String(existing.updated_at)) < Date.parse(pr.merged_at);
      const { error: stateError } = existing
        ? await db.from("repository_contribution_access").update(newer
          ? { repo: repository.full_name, revoked: true, updated_at: pr.merged_at }
          : { repo: repository.full_name, revoked: true }).eq("repo_id", repository.id)
        : await db.from("repository_contribution_access").upsert({ repo_id: repository.id, repo: repository.full_name, revoked: true, updated_at: pr.merged_at }, { onConflict: "repo_id" });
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

    const record = toRecord(repo, { ...pr, merged_at: pr.merged_at, body: pr.body ?? "" }, repository.id);
    const issueNumbers = [...new Set([...(pr.closed_issues ?? []), ...record.closed_issue_numbers])];
    const hearth = await hearthIdForRepo(db, repo);
    if (hearth.failed) {
      console.error("[sparkz:github.webhook] hearth lookup failed");
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
    // Only repositories mapped to exactly one Hearth are recorded.
    if (!hearth.id) return NextResponse.json({ ok: true, ignored: true });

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
    // The unique key stays stable across renames and distinguishes repositories that
    // reuse a name. `repo` on a webhook record is this internal identity key.
    const repoKey = canonicalRepoKey(repository.id);

    // The delivery log, the record and the agent row are one transaction
    // (record_github_delivery, migration 0037). First write wins for the record.
    const { data, error } = await db.rpc("record_github_delivery", {
      p_delivery_id: deliveryId,
      p_repo: repoKey,
      p_log_repo: repo,
      p_repo_id: repository.id,
      p_pr_number: record.pr_number,
      p_title: record.title,
      p_url: record.url,
      p_merged_at: record.merged_at,
      p_operator: record.operator,
      // The operator is declared in the PR body. Store whether the declaration names
      // the PR author, so readers never have to treat a declared name as confirmed.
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
      p_non_code_work: field(pr.body, "Non-code work"),
      p_provenance_missing: record.provenance_missing,
    });
    const status = (data as Array<{ status?: unknown }> | null)?.[0]?.status;
    if (error || (status !== "recorded" && status !== "duplicate")) {
      console.error("[sparkz:github.webhook] delivery write failed");
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
    if (status === "duplicate") return NextResponse.json({ ok: true, duplicate: true });
    return NextResponse.json({ ok: true, recorded: true });
  } catch {
    console.error("[sparkz:github.webhook] request failed");
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
