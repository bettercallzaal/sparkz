// Backfill merged pull-request contribution records from explicitly listed public GitHub repos.
// Dry-run by default. `--apply` requires SPARKZ_DATABASE_URL and inserts only missing rows.
// This script does not run migrations or update existing webhook records.

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const reposArg = args.find((arg) => arg.startsWith("--repos="))?.slice("--repos=".length);
const repos = (reposArg ?? "").split(",").map((repo) => repo.trim()).filter(Boolean);

if (args.includes("--help") || repos.length === 0) {
  console.log("Usage: node --env-file=.env.local scripts/backfill-pr-records.mjs --repos=owner/repo[,owner/repo...] [--apply]");
  console.log("Default mode only counts eligible merged PRs. --apply inserts missing rows into Neon.");
  process.exit(repos.length === 0 && !args.includes("--help") ? 2 : 0);
}

if (repos.some((repo) => !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo))) {
  console.error("Each repository must use owner/repo format.");
  process.exit(2);
}

const token = process.env.GITHUB_TOKEN;
const headers = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
};

async function github(path) {
  const response = await fetch(`https://api.github.com${path}`, { headers });
  if (!response.ok) throw new Error(`GitHub API returned HTTP ${response.status}`);
  return response.json();
}

function field(body, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const value = body?.match(new RegExp(`^[\\t ]*${escaped}[\\t ]*:[\\t ]*([^\\r\\n]*)$`, "im"))?.[1]?.trim();
  return value && !/^none$/i.test(value) ? value.slice(0, 2000) : null;
}

function toRecord(repo, pr) {
  const body = pr.body ?? "";
  const type = field(body, "Contribution type")?.toLowerCase();
  const contributionType = ["human", "ai", "mixed"].includes(type) ? type : null;
  const issueText = field(body, "Issue closed") ?? "";
  const issueNumbers = [...new Set([...issueText.matchAll(/(?:#|issues?\/)(\d+)/gi)].map((match) => Number(match[1])))];
  const operatorField = field(body, "Operator");
  const operator = operatorField ?? pr.user.login;
  const agent = field(body, "Agent");
  const bountyUrl = field(body, "Bounty link");
  return {
    repo,
    pr_number: pr.number,
    title: pr.title,
    url: pr.html_url,
    merged_at: pr.merged_at,
    operator,
    author: pr.user.login,
    contribution_type: contributionType,
    agent,
    closed_issue_numbers: issueNumbers,
    bounty_url: bountyUrl,
    bounty_status: bountyUrl ? (/^paid$/i.test(field(body, "Bounty status") ?? "") ? "paid" : "unfunded") : null,
    models: field(body, "Models"),
    process_and_skills: field(body, "Skills and process"),
    shareable_outputs: field(body, "Shareable outputs"),
    provenance_missing: !operatorField || !contributionType,
  };
}

async function mergedPulls(repo) {
  const metadata = await github(`/repos/${repo}`);
  if (metadata.private !== false) throw new Error(`Refusing ${repo}: repository visibility is not confirmed public.`);
  const rows = [];
  for (let page = 1; page <= 100; page++) {
    const pulls = await github(`/repos/${repo}/pulls?state=closed&per_page=100&page=${page}`);
    if (!Array.isArray(pulls)) throw new Error(`GitHub returned an invalid PR list for ${repo}.`);
    if (pulls.length === 0) break;
    rows.push(...pulls.filter((pr) => pr.merged_at).map((pr) => toRecord(repo, pr)));
    if (pulls.length < 100) break;
    if (page === 100) throw new Error(`Stopped at the 100-page safety limit for ${repo}.`);
  }
  return rows;
}

const records = [];
for (const repo of repos) records.push(...await mergedPulls(repo));
console.log(`Eligible merged PR records: ${records.length} across ${repos.length} confirmed public repos.`);
if (!apply) {
  console.log("Dry-run only; no database connection was opened and no records were written.");
  process.exit(0);
}

const databaseUrl = process.env.SPARKZ_DATABASE_URL;
if (!databaseUrl) {
  console.error("--apply requires SPARKZ_DATABASE_URL; no records were written.");
  process.exit(2);
}
const databaseHost = new URL(databaseUrl).hostname;
if (!databaseHost.endsWith(".neon.tech")) {
  console.error("--apply only accepts a Neon hostname; no records were written.");
  process.exit(2);
}

const { neon } = await import("@neondatabase/serverless");
const sql = neon(databaseUrl);
for (const row of records) {
  await sql`INSERT INTO contribution_records
    (repo, pr_number, title, url, merged_at, operator, author, contribution_type, agent,
     closed_issue_numbers, bounty_url, bounty_status, models, process_and_skills,
     shareable_outputs, provenance_missing)
    VALUES (${row.repo}, ${row.pr_number}, ${row.title}, ${row.url}, ${row.merged_at},
     ${row.operator}, ${row.author}, ${row.contribution_type}, ${row.agent},
     ${row.closed_issue_numbers}, ${row.bounty_url}, ${row.bounty_status}, ${row.models},
     ${row.process_and_skills}, ${row.shareable_outputs}, ${row.provenance_missing})
    ON CONFLICT (repo, pr_number) DO NOTHING`;
  if (row.agent) {
    await sql`INSERT INTO agents (name, operator) VALUES (${row.agent}, ${row.operator}) ON CONFLICT DO NOTHING`;
  }
}
console.log("Backfill complete. Existing records were preserved by ON CONFLICT DO NOTHING.");
