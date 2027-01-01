// Backfill merged pull-request contribution records from explicitly listed public GitHub repos.
// Dry-run by default. `--apply` requires SPARKZ_DATABASE_URL and writes missing rows plus
// fills only missing Hearth links and agent payout wallets resolved from linked Sparkz accounts.
// Apply only after migrations 0033, 0034, and 0035 are present in the target Neon branch.
import { hearthForRepo, linkedWalletForGithubUser, toRecord, upsertAgent, upsertContribution } from "../src/lib/contribution-records/backfill.mjs";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const reposArg = args.find((arg) => arg.startsWith("--repos="))?.slice("--repos=".length);
const repos = (reposArg ?? "").split(",").map((repo) => repo.trim()).filter(Boolean);

if (args.includes("--help") || repos.length === 0) {
  console.log("Usage: node --env-file=.env.local scripts/backfill-pr-records.mjs --repos=owner/repo[,owner/repo...] [--apply]");
  console.log("Default mode only counts eligible merged PRs. --apply writes missing rows and fills missing Hearth links and linked agent wallets in Neon.");
  console.log("Before --apply, run migrations 0033-0035 on the target Neon branch; this script requires their agent key and contribution columns.");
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
  if (!Number.isSafeInteger(metadata.id) || metadata.id <= 0) throw new Error(`Refusing ${repo}: GitHub repository ID is invalid.`);
  const rows = [];
  for (let page = 1; page <= 100; page++) {
    const pulls = await github(`/repos/${repo}/pulls?state=closed&per_page=100&page=${page}`);
    if (!Array.isArray(pulls)) throw new Error(`GitHub returned an invalid PR list for ${repo}.`);
    if (pulls.length === 0) break;
    rows.push(...pulls.filter((pr) => pr.merged_at).map((pr) => toRecord(repo, pr, metadata.id)));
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
  const hearthId = hearthByRepo.get(row.repo) ?? null;
  await upsertContribution(sql, row, hearthId);
  if (row.agent && row.operatorIsAuthor) {
    const payoutWallet = row.walletLookupGithubId ? walletByGithubId.get(row.walletLookupGithubId) ?? null : null;
    await upsertAgent(sql, row, payoutWallet);
  }
}
const linkedHearths = [...hearthByRepo.values()].filter(Boolean).length;
const linkedAgentWallets = [...walletByGithubId.values()].filter(Boolean).length;
console.log(`Backfill complete. Existing records were preserved; missing Hearth links were filled. Confirmed Hearth mappings: ${linkedHearths}/${repoNames.length}; linked account wallets available for agents: ${linkedAgentWallets}/${githubIds.length}.`);
