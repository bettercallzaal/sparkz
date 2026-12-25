// graded-clean-at-head: decide whether a PR has a CLEAN verdict at its CURRENT head.
// Pure logic is exported (evaluate) so the test can run it with no network.
// Comment bodies are untrusted data: they are only parsed here, never put in a shell.
//
// Only comments from VERDICT_LOGIN count, the account that posts every seat verdict (the same
// rule as zao-merge clean_verdict_at). No other comment can pass or block.
//
// A CLEAN is exact: the whole first line, within the first 400 characters, is one of
//   Seat evaluator verdict (...), head <40-hex>: **CLEAN**
//   Seat evaluator re-verdict (...), head <40-hex>: **CLEAN**
//   [<lane>, <machine>] grader (...), head <40-hex>: **CLEAN**
// Unbolded, trailing words ("pending"), quoted and "Example:" lines do not pass. The LAST
// comment that names the full head decides. It also fails if that comment has a line starting
// "withdrawn" (or retracted, revoked, rescinded), or a later comment withdraws it. An edited
// CLEAN (updated_at differs from created_at) does not pass; post it again as a new comment.
//
// NEEDS_WORK wins (ORD-2387, ORD-2525): a comment that says needs work in any spelling and
// names the head (7+ hex, any case) refuses, however many CLEANs come after it. This is read
// loosely on purpose, so it also catches a note such as "fixed the NEEDS_WORK, head is <sha>".
// Not blocking: an exact or legacy CLEAN at this head that mentions one in its body, and a
// verdict line that names only other heads. Only a new head clears it.
//
// Sticky (Codex, d3b448d9): every NEEDS_WORK failure this gate publishes starts its status
// description with "NEEDS_WORK at". On each run the gate reads its own earlier statuses on the
// head SHA, and if one of them recorded a NEEDS_WORK it fails again. So editing or deleting the
// blocking comment cannot let an older CLEAN pass at the same SHA; only a new head clears it.

const WINDOW = 400;
const SHA40 = /^[0-9a-f]{40}$/;
const VERDICT_LOGIN = "bettercallzaal";
const CLEAN_LINE = /^(?:Seat evaluator (?:re-)?verdict|\[[^\]\n]+\] grader) \([^\n]*\), head ([0-9a-f]{40}): \*\*CLEAN\*\*[ \t]*$/;
const CONTEXT = "graded-clean-at-head";
const STATUS_BOT = "github-actions[bot]";
const VERDICT_FORM = /^[^\n]*?(?:Seat evaluator (?:re-)?verdict\b|\[[^\]\n]+\] grader\b)[^\n]*?\bhead ([0-9a-f]{7,40})\b[^\n]*?\b(CLEAN|NEEDS[\s_\\-]*WORK)\b/i;
const LEGACY_FORM = /^[\s>*_#`]*VERDICT:[\s*_`]*(CLEAN|NEEDS[\s_\\-]*WORK)\b[^\n]*?\bat[\s*_`]+([0-9a-f]{7,40})\b/i;
const NEEDS = /needs(?:[\s_*\\-]|&nbsp;)*work/i;
const EARLIER_NEEDS = /\b(?:earlier|previous|prior)\s+needs[\s_\\-]*work/gi;
const HEX = /(?<![0-9a-z])[0-9a-f]{7,40}(?![0-9a-z])/gi;
const WITHDRAWN_LINE = /^[\s>*_#~`-]*(?:withdrawn|retracted|revoked|rescinded)\b/im;
const WITHDRAWS = /\b(?:withdr[ae]w\w*|retract\w*|revok\w*|rescind\w*)\b/i;

const firstLine = (body) => body.split("\n", 1)[0].replace(/\r$/, "");
const namesHead = (text, head) => (text.match(HEX) || []).some((sha) => head.startsWith(sha.toLowerCase()));
const trusted = (comments) => comments.filter((c) => c.user?.login === VERDICT_LOGIN && typeof c.body === "string");

// The SHA an exact CLEAN comment grades, or null.
function cleanSha(body) {
  const line = firstLine(body);
  const m = line.length <= WINDOW ? CLEAN_LINE.exec(line) : null;
  return m ? m[1] : null;
}

// First lines of the comments that say needs work about this head.
export function needsWorkAt(headSha, comments) {
  const head = headSha.toLowerCase();
  const out = [];
  for (const c of comments) {
    if (!NEEDS.test(c.body) || cleanSha(c.body) === head) continue;
    const line = firstLine(c.body);
    const v = VERDICT_FORM.exec(line);
    const g = v ? null : LEGACY_FORM.exec(line);
    const sha = (v?.[1] || g?.[2] || "").toLowerCase();
    const word = (v?.[2] || g?.[1] || "").toUpperCase();
    if (sha && !namesHead(line, head)) continue; // the verdict line names only other heads
    if (word === "CLEAN" && !NEEDS.test(line.replace(EARLIER_NEEDS, ""))) continue;
    if (sha || namesHead(c.body, head)) out.push(line.trim().slice(0, 160));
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
  const ok = trusted(comments);
  const blocks = needsWorkAt(headSha, ok);
  if (blocks.length) return fail(`NEEDS_WORK at ${short} (${blocks.length} found); a later CLEAN does not lift it, only a new head`);
  const at = ok.findLastIndex((c) => c.body.slice(0, WINDOW).toLowerCase().includes(headSha));
  if (at < 0) {
    const stale = ok.some((c) => (cleanSha(c.body) ?? headSha) !== headSha);
    return fail(stale ? `verdict at a stale head, none at ${short}` : `no verdict comment for head ${short}`);
  }
  if (cleanSha(ok[at].body) !== headSha) return fail(`latest comment naming ${short} has no exact CLEAN line`);
  if (ok[at].updated_at !== ok[at].created_at)
    return fail(`CLEAN comment for ${short} was edited; post it again as a new comment`);
  // A withdrawal need not name the full head: later comments count if they name it short, or say CLEAN.
  const withdrawn = WITHDRAWN_LINE.test(ok[at].body) || ok.slice(at + 1).some(
    (c) => WITHDRAWS.test(c.body) && (namesHead(c.body, headSha) || /\bCLEAN\b/i.test(c.body)),
  );
  if (withdrawn) return fail(`CLEAN at ${short} was withdrawn`);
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

export async function run(env = process.env, call = api) {
  const repo = env.GITHUB_REPOSITORY;
  const pr = env.PR_NUMBER;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo || "") || !/^\d+$/.test(pr || "")) throw new Error("bad repo or PR number");
  const prData = await call(`/repos/${repo}/pulls/${pr}`);
  const headSha = prData.head.sha;
  // A commit status on the head SHA can be required by name (issue_comment's own check cannot).
  const post = (state, description) =>
    call(`/repos/${repo}/statuses/${headSha}`, {
      method: "POST",
      body: JSON.stringify({ state, context: CONTEXT, description: description.slice(0, 140) }),
    });
  const all = async (path) => {
    const rows = [];
    for (let page = 1; ; page++) {
      const batch = await call(`${path}?per_page=100&page=${page}`);
      rows.push(...batch);
      if (batch.length < 100) return rows;
    }
  };
  // Pending first, so a run that dies part way never leaves an older pass standing.
  await post("pending", "reading verdict comments");
  let result;
  try {
    const comments = await all(`/repos/${repo}/issues/${pr}/comments`);
    const statuses = await all(`/repos/${repo}/commits/${headSha}/statuses`);
    result = evaluate(headSha, comments, statuses);
  } catch (e) {
    await post("failure", "could not read comments or statuses, not graded");
    throw e;
  }
  console.log(`${result.ok ? "PASS" : "FAIL"}: ${result.reason}`);
  await post(result.ok ? "success" : "failure", result.reason);
}

import { fileURLToPath } from "node:url";
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  run().catch((e) => {
    console.error(`grade-gate error: ${e.message}`);
    process.exit(1);
  });
}
