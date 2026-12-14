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

export function toRecord(repo, pr) {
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
