import { hearthSlugForRepo } from "./repo-map.mjs";

export function field(body, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const value = body?.match(new RegExp(`^[\\t ]*${escaped}[\\t ]*:[\\t ]*([^\\r\\n]*)$`, "im"))?.[1]?.trim();
  return value && !/^none$/i.test(value) ? value.slice(0, 2000) : null;
}

export function parseRepo(repo) {
  const match = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(repo);
  return match ? { owner: match[1], name: match[2] } : null;
}

export function toRecord(repo, pr, repoId) {
  if (!Number.isSafeInteger(repoId) || repoId <= 0) throw new Error("A confirmed GitHub repository ID is required.");
  const body = pr.body ?? "";
  const type = field(body, "Contribution type")?.toLowerCase();
  const contributionType = ["human", "ai", "mixed"].includes(type) ? type : null;
  const issueText = field(body, "Issue closed") ?? "";
  const issueNumbers = [...new Set([...issueText.matchAll(/(?:#|issues?\/)(\d+)/gi)].map((match) => Number(match[1])))];
  const operatorField = field(body, "Operator");
  const operator = operatorField ?? pr.user.login;
  const agent = field(body, "Agent");
  const bountyUrl = field(body, "Bounty link");
  const githubUserId = Number.isSafeInteger(pr.user.id) && pr.user.id > 0 ? String(pr.user.id) : null;
  // The Operator line is free text in a public PR body. It only binds an agent to an operator,
  // or allows a linked-wallet lookup, when it names the GitHub account that opened the PR.
  const operatorIsAuthor = !operatorField || operatorField.toLowerCase() === pr.user.login.toLowerCase();
  const walletLookupGithubId = operatorIsAuthor ? githubUserId : null;
  return {
    repo,
    repo_id: repoId,
    repo_visibility: "public",
    pr_number: pr.number,
    title: pr.title,
    url: pr.html_url,
    merged_at: pr.merged_at,
    operator,
    author: pr.user.login,
    githubUserId,
    walletLookupGithubId,
    operatorIsAuthor,
    contribution_type: contributionType,
    agent,
    closed_issue_numbers: issueNumbers,
    bounty_url: bountyUrl,
    // A PR body cannot mark its own bounty as paid; payment status is set by a trusted path only.
    bounty_status: bountyUrl ? "unfunded" : null,
    models: field(body, "Models"),
    process_and_skills: field(body, "Skills and process"),
    shareable_outputs: field(body, "Shareable outputs"),
    provenance_missing: !operatorField || !contributionType,
  };
}

export function canonicalRepoKey(repoId) {
  if (!Number.isSafeInteger(repoId) || repoId <= 0) throw new Error("A confirmed GitHub repository ID is required.");
  return `github-repo:${repoId}`;
}

export async function upsertContribution(sql, row, hearthId) {
  const repoKey = canonicalRepoKey(row.repo_id);

  // Re-key the older name-based row in place where there is no ID-backed row yet.
  // This prevents the public backfill from duplicating work already recorded by #489.
  await sql`UPDATE contribution_records AS legacy
    SET repo = ${repoKey}, repo_id = ${row.repo_id}, repo_visibility = 'public',
        hearth_id = COALESCE(legacy.hearth_id, ${hearthId})
    WHERE legacy.repo = ${row.repo} AND legacy.pr_number = ${row.pr_number}
      AND NOT EXISTS (
        SELECT 1 FROM contribution_records AS current
        WHERE current.repo = ${repoKey} AND current.pr_number = ${row.pr_number}
      )`;

  await sql`INSERT INTO contribution_records
    (repo, repo_id, repo_visibility, pr_number, title, url, merged_at, operator, operator_is_author, author,
     contribution_type, agent, hearth_id, closed_issue_numbers, bounty_url, bounty_status,
     models, process_and_skills, shareable_outputs, provenance_missing)
    VALUES (${repoKey}, ${row.repo_id}, 'public', ${row.pr_number}, ${row.title}, ${row.url},
     ${row.merged_at}, ${row.operator}, ${row.operatorIsAuthor}, ${row.author}, ${row.contribution_type}, ${row.agent},
     ${hearthId}, ${row.closed_issue_numbers}, ${row.bounty_url}, ${row.bounty_status},
     ${row.models}, ${row.process_and_skills}, ${row.shareable_outputs}, ${row.provenance_missing})
    ON CONFLICT (repo, pr_number) DO UPDATE
      SET repo_id = EXCLUDED.repo_id,
          repo_visibility = 'public',
          hearth_id = COALESCE(contribution_records.hearth_id, EXCLUDED.hearth_id)`;

  // If an ID-backed row already existed, keep the older row stored but out of the
  // public read. Its data is not deleted or exposed as a second card entry.
  await sql`UPDATE contribution_records AS legacy
    SET repo_visibility = NULL
    WHERE legacy.repo = ${row.repo} AND legacy.pr_number = ${row.pr_number}
      AND legacy.repo_id IS NULL
      AND EXISTS (
        SELECT 1 FROM contribution_records AS current
        WHERE current.repo = ${repoKey} AND current.pr_number = ${row.pr_number}
      )`;
}

export async function upsertAgent(sql, row, payoutWallet) {
  await sql`INSERT INTO agents (name, operator, payout_wallet)
    VALUES (${row.agent}, ${row.operator}, ${payoutWallet})
    ON CONFLICT (operator, name) DO UPDATE
      SET payout_wallet = COALESCE(agents.payout_wallet, EXCLUDED.payout_wallet)
      WHERE agents.payout_wallet IS NULL AND EXCLUDED.payout_wallet IS NOT NULL`;
}

export function uniqueHearthId(rows) {
  return rows.length === 1 && typeof rows[0]?.id === "string" ? rows[0].id : null;
}

export function uniqueLinkedWallet(rows) {
  if (rows.length !== 1 || typeof rows[0]?.subject !== "string") return null;
  return /^0x[0-9a-f]{40}$/i.test(rows[0].subject) ? rows[0].subject.toLowerCase() : null;
}

export async function hearthForRepo(sql, repo) {
  const parts = parseRepo(repo);
  // Only repositories configured in the source-controlled mapping link a Hearth,
  // and the database row must carry the slug the mapping names.
  const slug = hearthSlugForRepo(repo);
  if (!parts || !slug) return null;
  const rows = await sql`
    SELECT id, slug FROM hearths
    WHERE lower(metadata->>'repo_owner') = lower(${parts.owner})
      AND lower(metadata->>'repo_name') = lower(${parts.name})
  `;
  const id = uniqueHearthId(rows);
  return id && rows[0]?.slug === slug ? id : null;
}

export async function linkedWalletForGithubUser(sql, githubUserId) {
  if (!/^\d{1,20}$/.test(githubUserId ?? "")) return null;
  const rows = await sql`
    SELECT wallet.subject
    FROM account_identities AS github
    JOIN account_identities AS wallet ON wallet.account_id = github.account_id
    WHERE github.provider = 'github'
      AND github.subject = ${githubUserId}
      AND wallet.provider = 'wallet'
    ORDER BY wallet.created_at ASC
    LIMIT 2
  `;
  return uniqueLinkedWallet(rows);
}
