// Backfill merged pull-request contribution records from explicitly listed public GitHub repos.
// Dry-run by default. `--apply` requires SPARKZ_DATABASE_URL and writes missing rows plus
// fills only missing Hearth links and agent payout wallets resolved from linked Sparkz accounts.
import { hearthForRepo, linkedWalletForGithubUser, toRecord } from "../src/lib/contribution-records/backfill.mjs";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const reposArg = args.find((arg) => arg.startsWith("--repos="))?.slice("--repos=".length);
const repos = (reposArg ?? "").split(",").map((repo) => repo.trim()).filter(Boolean);

if (args.includes("--help") || repos.length === 0) {
  console.log("Usage: node --env-file=.env.local scripts/backfill-pr-records.mjs --repos=owner/repo[,owner/repo...] [--apply]");
  console.log("Default mode only counts eligible merged PRs. --apply writes missing rows and fills missing Hearth links and linked agent wallets in Neon.");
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
const repoNames = [...new Set(records.map((row) => row.repo))];
const githubIds = [...new Set(records.filter((row) => row.agent && row.walletLookupGithubId).map((row) => row.walletLookupGithubId))];
const [hearthEntries, walletEntries] = await Promise.all([
  Promise.all(repoNames.map(async (repo) => [repo, await hearthForRepo(sql, repo)])),
  Promise.all(githubIds.map(async (id) => [id, await linkedWalletForGithubUser(sql, id)])),
]);
const hearthByRepo = new Map(hearthEntries);
const walletByGithubId = new Map(walletEntries);

for (const row of records) {
  const { githubUserId, walletLookupGithubId, operatorIsAuthor, ...contribution } = row;
  const hearthId = hearthByRepo.get(row.repo) ?? null;
  await sql`INSERT INTO contribution_records
    (repo, pr_number, title, url, merged_at, operator, operator_is_author, author,
     contribution_type, agent,
     hearth_id, closed_issue_numbers, bounty_url, bounty_status, models, process_and_skills,
     shareable_outputs, provenance_missing)
    VALUES (${contribution.repo}, ${contribution.pr_number}, ${contribution.title}, ${contribution.url},
     ${contribution.merged_at}, ${contribution.operator}, ${operatorIsAuthor}, ${contribution.author},
     ${contribution.contribution_type}, ${contribution.agent}, ${hearthId},
     ${contribution.closed_issue_numbers}, ${contribution.bounty_url}, ${contribution.bounty_status},
     ${contribution.models}, ${contribution.process_and_skills}, ${contribution.shareable_outputs},
     ${contribution.provenance_missing})
    ON CONFLICT (repo, pr_number) DO UPDATE
      SET hearth_id = EXCLUDED.hearth_id
      WHERE contribution_records.hearth_id IS NULL AND EXCLUDED.hearth_id IS NOT NULL`;
  if (row.agent && operatorIsAuthor) {
    const payoutWallet = row.walletLookupGithubId ? walletByGithubId.get(row.walletLookupGithubId) ?? null : null;
    await sql`INSERT INTO agents (name, operator, payout_wallet)
      VALUES (${row.agent}, ${row.operator}, ${payoutWallet})
      ON CONFLICT (name) DO UPDATE
        SET payout_wallet = COALESCE(agents.payout_wallet, EXCLUDED.payout_wallet)
        WHERE agents.payout_wallet IS NULL AND EXCLUDED.payout_wallet IS NOT NULL`;
  }
}
const linkedHearths = [...hearthByRepo.values()].filter(Boolean).length;
const linkedAgentWallets = [...walletByGithubId.values()].filter(Boolean).length;
console.log(`Backfill complete. Existing records were preserved; missing Hearth links were filled. Confirmed Hearth mappings: ${linkedHearths}/${repoNames.length}; linked account wallets available for agents: ${linkedAgentWallets}/${githubIds.length}.`);
