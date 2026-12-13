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

const WINDOW = 400;
const SHA40 = /^[0-9a-f]{40}$/;
const FORM = /^(?:Seat evaluator (?:re-)?verdict|\[[^\]\n]+\] grader)[^\n]*?, head ([0-9a-f]{40}): \**(CLEAN|NEEDS_WORK)\**([^\n]*)/;
const ALLOWED_ASSOC = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

export function evaluate(headSha, comments) {
  if (!SHA40.test(headSha)) return fail("cannot read the PR head SHA");
  const short = headSha.slice(0, 8);
  const ok = comments.filter((c) => ALLOWED_ASSOC.has(c.author_association) && typeof c.body === "string");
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
  const result = evaluate(headSha, comments);
  console.log(`${result.ok ? "PASS" : "FAIL"}: ${result.reason}`);
  // A commit status on the head SHA works for both triggers and can be required by name.
  await api(`/repos/${repo}/statuses/${headSha}`, {
    method: "POST",
    body: JSON.stringify({
      state: result.ok ? "success" : "failure",
      context: "graded-clean-at-head",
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
