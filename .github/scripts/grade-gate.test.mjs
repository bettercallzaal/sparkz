// Run locally: node .github/scripts/grade-gate.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluate, needsWorkRecorded, run } from "./grade-gate.mjs";

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);
const c = (body, login = "bettercallzaal") => ({ body, user: { login }, author_association: "OWNER" });
const seat = (sha, word) => `Seat evaluator verdict (read-only), head ${sha}: ${word}`;
let n = 0;
function t(name, got, ok, reasonRe) {
  assert.equal(got.ok, ok, `${name}: ${got.reason}`);
  if (reasonRe) assert.match(got.reason, reasonRe, name);
  n++;
  console.log(`ok ${n} - ${name} -> ${got.ok ? "PASS" : "FAIL"} (${got.reason})`);
}

t("CLEAN at head passes", evaluate(HEAD, [c(seat(HEAD, "**CLEAN**"))]), true);
t("lane-form grader CLEAN passes", evaluate(HEAD, [c(`[desktop, win] grader (codex), head ${HEAD}: **CLEAN**`)]), true);
t("CLEAN at an old head fails", evaluate(HEAD, [c(seat(OLD, "**CLEAN**"))]), false, /stale head/);
t("NEEDS_WORK after CLEAN at same head fails",
  evaluate(HEAD, [c(seat(HEAD, "**CLEAN**")), c(seat(HEAD, "**NEEDS_WORK** broke it"))]), false, /NEEDS_WORK/);
t("CLEAN after NEEDS_WORK at same head fails (NEEDS_WORK wins, ORD-2387)",
  evaluate(HEAD, [c(seat(HEAD, "**NEEDS_WORK**")), c(seat(HEAD, "**CLEAN**"))]), false, /NEEDS_WORK.*new head/);
t("CLEAN pending fails", evaluate(HEAD, [c(seat(HEAD, "**CLEAN** pending CI green"))]), false, /exact CLEAN line/);
t("CLEAN. pending (unbolded) fails", evaluate(HEAD, [c(seat(HEAD, "CLEAN pending CI"))]), false, /exact CLEAN line/);
t("no comment fails", evaluate(HEAD, []), false, /no verdict/);
t("unrelated comment fails", evaluate(HEAD, [c("looks good")]), false, /no verdict/);
t("unbolded CLEAN fails (exact first-line shape only)", evaluate(HEAD, [c(seat(HEAD, "CLEAN"))]), false, /exact CLEAN line/);
t("verdict from another account is ignored, collaborator or not", evaluate(HEAD, [c(seat(HEAD, "**CLEAN**"), "some-collaborator")]), false, /no verdict/);
t("withdrawal naming head with no verdict word fails",
  evaluate(HEAD, [c(seat(HEAD, "**CLEAN**")), c(`Withdrawn, head ${HEAD} changed`)]), false, /exact CLEAN line/);
t("verdict word past 400 chars is not read",
  evaluate(HEAD, [c(`Seat evaluator verdict (${"x".repeat(420)}), head ${HEAD}: **CLEAN**`)]), false);
t("bad head sha fails", evaluate("nope", []), false, /head SHA/);

// ORD-2387: NEEDS_WORK in any form at the head wins over every CLEAN; only a new head clears it.
const H = "0123456789abcdef0123456789abcdef01234567";
const H2 = "fedcba9876543210fedcba9876543210fedcba98";
const NW = /NEEDS_WORK at 01234567/;
t("legacy 'VERDICT: NEEDS_WORK at <8-hex>' then a newer CLEAN fails (sparkz 613, zorca 49)",
  evaluate(H, [c(`VERDICT: NEEDS_WORK at ${H.slice(0, 8)} (Codex read-only, Mac orchestrator)`), c(seat(H, "**CLEAN**"))]), false, NW);
t("legacy 'VERDICT: NEEDS_WORK at <40-hex>' then a newer CLEAN fails",
  evaluate(H, [c(`VERDICT: NEEDS_WORK at ${H}`), c(seat(H, "**CLEAN**"))]), false, NW);
t("legacy bold '**VERDICT: NEEDS_WORK** at <7-hex>' then CLEAN fails",
  evaluate(H, [c(`**VERDICT: NEEDS_WORK** at ${H.slice(0, 7)}`), c(seat(H, "**CLEAN**"))]), false, NW);
t("NEEDS_WORK then two newer CLEANs at the same head fails (ZAOfractal 84)",
  evaluate(H, [c(seat(H, "**NEEDS_WORK**")), c(seat(H, "**CLEAN**")), c(seat(H, "**CLEAN**"))]), false, NW);
t("unbolded NEEDS_WORK then CLEAN fails",
  evaluate(H, [c(seat(H, "NEEDS_WORK, see below")), c(seat(H, "**CLEAN**"))]), false, NW);
t("NEEDS_WORK with an uppercase sha then CLEAN fails",
  evaluate(H, [c(`Seat evaluator verdict (x), head ${H.toUpperCase()}: **NEEDS_WORK**`), c(seat(H, "**CLEAN**"))]), false, NW);
t("NEEDS_WORK at a 39-char prefix then CLEAN fails",
  evaluate(H, [c(seat(H.slice(0, 39), "**NEEDS_WORK**")), c(seat(H, "**CLEAN**"))]), false, NW);
t("lane-form grader NEEDS_WORK at a 7-hex prefix then CLEAN fails",
  evaluate(H, [c(`[mac, orchestrator] grader (codex), head ${H.slice(0, 7)}: NEEDS_WORK`), c(seat(H, "**CLEAN**"))]), false, NW);
t("a NEEDS_WORK at an OLD head does not block a CLEAN at the new head (a new head clears it)",
  evaluate(H, [c(`VERDICT: NEEDS_WORK at ${H2.slice(0, 8)}`), c(seat(H2, "**NEEDS_WORK**")), c(seat(H, "**CLEAN**"))]), true);
t("a CLEAN line with a note about an earlier NEEDS_WORK is not exact, and does not block a later exact CLEAN",
  evaluate(H, [c(seat(H, "**CLEAN** (the earlier NEEDS_WORK at an old head is fixed)")), c(seat(H, "**CLEAN**"))]), true);
t("a NEEDS_WORK from another account is ignored",
  evaluate(H, [c(`VERDICT: NEEDS_WORK at ${H.slice(0, 8)}`, "stranger"), c(seat(H, "**CLEAN**"))]), true);
t("a 6-hex prefix is too short to read as this head",
  evaluate(H, [c(`VERDICT: NEEDS_WORK at ${H.slice(0, 6)}`), c(seat(H, "**CLEAN**"))]), true);
t("legacy 'VERDICT: CLEAN at <8-hex>' alone still does not pass (CLEAN needs the exact form)",
  evaluate(H, [c(`VERDICT: CLEAN at ${H.slice(0, 8)}`)]), false, /no verdict/);

// Codex at d3b448d9: the verdict word must end there.
t("'CLEANED' is not CLEAN", evaluate(H, [c(seat(H, "**CLEANED**"))]), false, /exact CLEAN line/);
t("unbolded 'CLEANED up' is not CLEAN", evaluate(H, [c(seat(H, "CLEANED up"))]), false, /exact CLEAN line/);
t("'CLEAN_X' is not CLEAN", evaluate(H, [c(seat(H, "CLEAN_X"))]), false, /exact CLEAN line/);
t("'**CLEAN**, ok' has trailing text, so it fails", evaluate(H, [c(seat(H, "**CLEAN**, ok"))]), false, /exact CLEAN line/);

// Codex at d3b448d9: a NEEDS_WORK this gate recorded on the SHA sticks, even after the comment is edited away.
const st = (state, description, login = "github-actions[bot]") =>
  ({ context: "graded-clean-at-head", state, description, creator: { login } });
const nwStatus = st("failure", `NEEDS_WORK at ${H.slice(0, 8)} (1 found); a later CLEAN does not lift it, only a new head`);
t("NEEDS_WORK comment edited away, older CLEAN left: a recorded NEEDS_WORK still fails",
  evaluate(H, [c(seat(H, "**CLEAN**")), c("(edited: verdict removed)")], [nwStatus]), false, /NEEDS_WORK at 01234567 was recorded/);
t("NEEDS_WORK comment deleted, CLEAN left: still fails",
  evaluate(H, [c(seat(H, "**CLEAN**"))], [st("success", "CLEAN at 01234567"), nwStatus]), false, /only a new head/);
t("a recorded 'no verdict' failure does not stick", evaluate(H, [c(seat(H, "**CLEAN**"))], [st("failure", "no verdict comment for head 01234567")]), true);
t("a NEEDS_WORK status from another account does not count",
  evaluate(H, [c(seat(H, "**CLEAN**"))], [st("failure", "NEEDS_WORK at 01234567", "someone")]), true);
t("a NEEDS_WORK status under another context does not count",
  evaluate(H, [c(seat(H, "**CLEAN**"))], [{ ...nwStatus, context: "ci" }]), true);
t("the failure this gate publishes for a NEEDS_WORK is itself sticky",
  { ok: needsWorkRecorded([st("failure", evaluate(H, [c(seat(H, "**NEEDS_WORK**"))]).reason)]) === false, reason: "recorded" }, false);
t("the single-form NEEDS_WORK failure is sticky too",
  { ok: !needsWorkRecorded([st("failure", evaluate(H, [c(seat(H, "**CLEAN**")), c(`Seat evaluator verdict (x), head ${H}: **NEEDS_WORK**`)]).reason)]), reason: "recorded" }, false);
// ORD-2525 item 2: needs work at this head blocks in any form.
const ok8 = seat(H, "**CLEAN**");
for (const [name, body] of [
  ["verdict word alone, head on a later line", `NEEDS_WORK\n\nHead ${H}. Second grade.`],
  ["'needs work' in words, short head", `This still needs work at ${H.slice(0, 7)}.`],
  ["'NEEDS WORK' in a bold seat line", seat(H, "**NEEDS WORK**")],
  ["'needs-work' with a backticked head", `Verdict: needs-work (\`${H.slice(0, 12)}\`)`],
  ["escaped NEEDS\\_WORK", `NEEDS\\_WORK at ${H}`],
  ["verdict past the 400 character window", `${"x".repeat(500)}\nNEEDS_WORK at ${H}`],
  ["a CLEAN line that itself says needs work", seat(H, "**CLEAN** then NEEDS_WORK on a second read")],
]) t(`${name}, then CLEAN, fails`, evaluate(H, [c(body), c(ok8)]), false, NW);
t("an exact CLEAN whose body mentions an earlier NEEDS_WORK passes",
  evaluate(H, [c(`${ok8}\n\nThe NEEDS_WORK at ${H2.slice(0, 8)} is fixed.`)]), true);
t("a legacy VERDICT: CLEAN whose body says NEEDS_WORK does not block",
  evaluate(H, [c(ok8), c(`VERDICT: CLEAN at ${H.slice(0, 8)}\n\nRefuses NEEDS_WORK verdicts.`)]), true);
t("an old-head NEEDS_WORK that also names this head does not block",
  evaluate(H, [c(`VERDICT: NEEDS_WORK at ${H2.slice(0, 8)}\n\nmerge base ${H}`), c(ok8)]), true);

// A verdict line can name an older head before the one it grades. Skip it only if no head on it matches.
for (const [name, body] of [
  ["an older head named before the graded one", `Seat evaluator re-verdict (fix after head ${H2.slice(0, 8)}), head ${H}: **NEEDS_WORK**`],
  ["this head named before an older one", `Seat evaluator verdict (x), head ${H.slice(0, 8)}: NEEDS_WORK, was head ${H2.slice(0, 8)}`],
  ["a legacy line naming an older head first", `VERDICT: NEEDS_WORK at ${H2.slice(0, 8)}, still broken at ${H.slice(0, 8)}`],
  ["a line that opens with 'CLEAN up after head'", `Seat evaluator re-verdict (CLEAN up after head ${H2.slice(0, 8)}), head ${H}: **NEEDS_WORK**`],
]) t(`${name}: NEEDS_WORK after CLEAN fails`, evaluate(H, [c(ok8), c(body)]), false, NW);

// ORD-2525 item 3: withdrawn, pending or example CLEAN is not CLEAN.
const EX = /exact CLEAN line|no verdict/;
t("an example line is not a verdict", evaluate(H, [c(`Example: ${ok8}`)]), false, EX);
t("a quoted example is not a verdict", evaluate(H, [c(`> ${ok8}`)]), false, EX);
t("a verdict shape without the (...) is not exact", evaluate(H, [c(`Seat evaluator verdict example, head ${H}: **CLEAN**`)]), false, EX);
t("a CRLF exact CLEAN passes", evaluate(H, [c(`${ok8}\r\n\r\nnotes`)]), true);
t("a CLEAN edited to say withdrawn below fails", evaluate(H, [c(`${ok8}\n\nWithdrawn: wrong head graded.`)]), false, /withdrawn/);
t("a later withdrawal with a short head fails", evaluate(H, [c(ok8), c(`I retract my verdict at ${H.slice(0, 8)}.`)]), false, /withdrawn/);
t("a later withdrawal with no head fails", evaluate(H, [c(ok8), c("Withdrawing the CLEAN above.")]), false, /withdrawn/);
t("a new exact CLEAN after a withdrawal passes", evaluate(H, [c(ok8), c("Withdrawing the CLEAN above."), c(ok8)]), true);

// An edited CLEAN does not count: its text may not be what the grader posted.
const at = (body, created_at, updated_at) => ({ ...c(body), created_at, updated_at });
const T0 = "2026-12-23T10:00:00Z";
const T1 = "2026-12-23T11:00:00Z";
t("an unedited CLEAN with timestamps passes", evaluate(H, [at(ok8, T0, T0)]), true);
t("an edited CLEAN fails", evaluate(H, [at(ok8, T0, T1)]), false, /was edited/);
t("an older unedited CLEAN does not stand in for a later edited one",
  evaluate(H, [at(ok8, T0, T0), at(ok8, T0, T1)]), false, /was edited/);
t("a new unedited CLEAN after an edited one passes", evaluate(H, [at(ok8, T0, T1), at(ok8, T1, T1)]), true);

// ORD-2525 item 4: an unreadable page must not leave an older pass standing.
const env = { GITHUB_REPOSITORY: "o/r", PR_NUMBER: "1" };
const fake = (failOn) => {
  const posted = [];
  const api = async (path, init) => {
    if (init?.method === "POST") return posted.push(JSON.parse(init.body));
    if (failOn && path.includes(failOn)) throw new Error("GET -> 502");
    if (path.includes("/pulls/")) return { head: { sha: H } };
    return path.includes("/comments") ? [c(ok8)] : [];
  };
  return { api, posted };
};
for (const [name, failOn] of [["comments", "/comments"], ["statuses", "/statuses?"]]) {
  const f = fake(failOn);
  await assert.rejects(run(env, f.api), /502/);
  assert.deepEqual(f.posted.map((p) => p.state), ["pending", "failure"], name);
  assert.ok(!f.posted[1].description.startsWith("NEEDS_WORK at"), "a read error must not stick");
  console.log(`ok ${++n} - unreadable ${name} posts pending then failure`);
}
{
  const f = fake();
  await run(env, f.api);
  assert.deepEqual(f.posted.map((p) => p.state), ["pending", "success"]);
  console.log(`ok ${++n} - a readable PR posts pending then success`);
}
// Comments and statuses past the first page of 100 are read.
const paged = async (comments, statuses = []) => {
  const posted = [];
  await run(env, async (path, init) => {
    if (init?.method === "POST") return posted.push(JSON.parse(init.body));
    if (path.includes("/pulls/")) return { head: { sha: H } };
    const rows = path.includes("/comments") ? comments : statuses;
    const page = Number(new URL(path, "https://x").searchParams.get("page"));
    return rows.slice((page - 1) * 100, page * 100);
  });
  return posted.at(-1);
};
const filler = Array.from({ length: 100 }, () => c("chatter"));
assert.equal((await paged([...filler, c(ok8)])).state, "success");
console.log(`ok ${++n} - a CLEAN on comment page 2 passes`);
assert.match((await paged([c(ok8), ...filler.slice(1), c(seat(H, "**NEEDS_WORK**"))])).description, NW);
console.log(`ok ${++n} - a NEEDS_WORK on comment page 2 fails`);
assert.match((await paged([c(ok8)], [...Array(100).fill(st("success", "CLEAN")), nwStatus])).description, /was recorded/);
console.log(`ok ${++n} - a recorded NEEDS_WORK on status page 2 sticks`);

const yml = readFileSync(new URL("../workflows/grade-gate.yml", import.meta.url), "utf8");
assert.match(yml, /types: \[created, edited, deleted\]/);
console.log(`ok ${++n} - deleting a comment re-runs the check`);
// Comment lines may name the refused triggers; the YAML itself may not.
const code = yml.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
assert.doesNotMatch(code, /\bpull_request(_target)?\s*:/);
console.log(`ok ${++n} - no pull_request trigger: GitHub refuses _target here, plain runs PR code with the token`);
console.log(`all ${n} passed`);
