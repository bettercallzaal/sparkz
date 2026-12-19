// graded-clean-at-head: decide whether a PR has a CLEAN verdict at its CURRENT head.
// Pure logic is exported (evaluate) so the test can run it with no network.
// Comment bodies are untrusted data: they are only parsed here, never put in a shell.
//
// Verdict line forms (first line of the comment, within the first 400 characters):
//   Seat evaluator verdict (...), head <40-hex>: **CLEAN**
//   Seat evaluator re-verdict (...), head <40-hex>: **NEEDS_WORK** note
//   [<lane>, <machine>] grader (...), head <40-hex>: **CLEAN**
// Like the merge gate (zaal-dotfiles bin/zao-merge-lane-batch), the word is read with
// `head <sha>: \**(CLEAN|NEEDS_WORK)`, so an UNBOLDED CLEAN passes here too. A CLEAN followed
// by "pending" is refused. The LAST allowed-author comment that names the head decides.
//
// NEEDS_WORK wins (ORD-2387, the same rule as zao-merge in zaal-dotfiles, needs_work_at):
// a NEEDS_WORK from any allowed author at the head refuses, however many CLEANs come after
// it. A NEEDS_WORK is read loosely so it is never missed: the exact form above, the form with
// the word unbolded or the sha in another case or cut to 7+ hex (a prefix of the head), and
// the legacy grader line "VERDICT: NEEDS_WORK at <sha>". Only the first verdict word after
// the sha counts, so a CLEAN line that mentions an earlier NEEDS_WORK does not block. Loose
// reading only ever blocks; CLEAN still needs the exact form. Only a new head clears it.
//
// The verdict word must end there: "CLEANED" or "CLEAN_X" is not CLEAN (Codex, d3b448d9).
//
// Sticky (Codex, d3b448d9): every NEEDS_WORK failure this gate publishes starts its status
// description with "NEEDS_WORK at". On each run the gate reads its own earlier statuses on the
// head SHA, and if one of them recorded a NEEDS_WORK it fails again. So editing or deleting the
// blocking comment cannot let an older CLEAN pass at the same SHA; only a new head clears it.

const WINDOW = 400;
const SHA40 = /^[0-9a-f]{40}$/;
const FORM = /^(?:Seat evaluator (?:re-)?verdict|\[[^\]\n]+\] grader)[^\n]*?, head ([0-9a-f]{40}): \**(CLEAN|NEEDS_WORK)(?![A-Za-z0-9_])\**([^\n]*)/;
const ALLOWED_ASSOC = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const CONTEXT = "graded-clean-at-head";
const STATUS_BOT = "github-actions[bot]";
const NEAR_FORM = /^[^\n]*?(?:Seat evaluator (?:re-)?verdict\b|\[[^\]\n]+\] grader\b)[^\n]*?\bhead ([0-9a-f]{7,40})\b[^\n]*?\b(CLEAN|NEEDS_WORK)\b/i;
const LEGACY_FORM = /^[\s>*_#`]*VERDICT:[\s*_`]*(CLEAN|NEEDS_WORK)\b[\s*_`]*at\s+([0-9a-f]{7,40})\b/i;

// First lines of allowed-author comments whose verdict word at this head is NEEDS_WORK, in any form.
export function needsWorkAt(headSha, comments) {
  const head = headSha.toLowerCase();
  const out = [];
  for (const c of comments) {
    const first = c.body.slice(0, WINDOW);
    const line = first.split("\n", 1)[0];
    let sha, word;
    const m = FORM.exec(first);
    const n = m ? null : NEAR_FORM.exec(line);
    const g = m || n ? null : LEGACY_FORM.exec(line);
    if (m) [sha, word] = [m[1], m[2]];
    else if (n) [sha, word] = [n[1], n[2]];
    else if (g) [word, sha] = [g[1], g[2]];
    else continue;
    if (word.toUpperCase() === "NEEDS_WORK" && head.startsWith(sha.toLowerCase())) out.push(line.trim().slice(0, 160));
  }
  return out;
}

// True when this gate already published a NEEDS_WORK failure on this SHA (statuses are per SHA).
export function needsWorkRecorded(statuses) {
  return (statuses || []).some(
    (s) => s && s.context === CONTEXT && s.state === "failure" && typeof s.description === "string" &&
      s.description.startsWith("NEEDS_WORK at") && (!s.creator || s.creator.login === STATUS_BOT),
  );
}

export function evaluate(headSha, comments, priorStatuses = []) {
  if (!SHA40.test(headSha)) return fail("cannot read the PR head SHA");
  const short = headSha.slice(0, 8);
  if (needsWorkRecorded(priorStatuses))
    return fail(`NEEDS_WORK at ${short} was recorded; editing or deleting the comment does not lift it, only a new head`);
  const ok = comments.filter((c) => ALLOWED_ASSOC.has(c.author_association) && typeof c.body === "string");
  const blocks = needsWorkAt(headSha, ok);
  if (blocks.length) return fail(`NEEDS_WORK at ${short} (${blocks.length} found); a later CLEAN does not lift it, only a new head`);
  const naming = ok.filter((c) => c.body.slice(0, WINDOW).includes(headSha));
  if (naming.length === 0) {
    const stale = ok.some((c) => {
      const m = FORM.exec(c.body.slice(0, WINDOW));
      return m && m[1] !== headSha;
    });
    return fail(stale ? `verdict at a stale head, none at ${short}` : `no verdict comment for head ${short}`);
  }
  const last = naming[naming.length - 1];
  const m = FORM.exec(last.body.slice(0, WINDOW));
  if (!m || m[1] !== headSha) return fail(`latest comment naming ${short} has no verdict line`);
  if (m[2] === "NEEDS_WORK") return fail(`NEEDS_WORK at ${short}`);
  if (/^\s*(?:[-:,.]\s*)?pending\b/i.test(m[3])) return fail(`CLEAN pending at ${short}, not a clean verdict`);
  return { ok: true, reason: `CLEAN at ${short}` };
}

function fail(reason) {
  return { ok: false, reason };
}

async function api(path, init = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      ...(init.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`${init.method || "GET"} ${path} -> ${res.status}`);
  return res.json();
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY;
  const pr = process.env.PR_NUMBER;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo || "") || !/^\d+$/.test(pr || "")) throw new Error("bad repo or PR number");
  const prData = await api(`/repos/${repo}/pulls/${pr}`);
  const headSha = prData.head.sha;
  const comments = [];
  for (let page = 1; ; page++) {
    const batch = await api(`/repos/${repo}/issues/${pr}/comments?per_page=100&page=${page}`);
    comments.push(...batch);
    if (batch.length < 100) break;
  }
  const statuses = [];
  for (let page = 1; ; page++) {
    const batch = await api(`/repos/${repo}/commits/${headSha}/statuses?per_page=100&page=${page}`);
    statuses.push(...batch);
    if (batch.length < 100) break;
  }
  const result = evaluate(headSha, comments, statuses);
  console.log(`${result.ok ? "PASS" : "FAIL"}: ${result.reason}`);
  // A commit status on the head SHA works for both triggers and can be required by name.
  await api(`/repos/${repo}/statuses/${headSha}`, {
    method: "POST",
    body: JSON.stringify({
      state: result.ok ? "success" : "failure",
      context: CONTEXT,
      description: result.reason.slice(0, 140),
    }),
  });
}

import { fileURLToPath } from "node:url";
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(`grade-gate error: ${e.message}`);
    process.exit(1);
  });
}
