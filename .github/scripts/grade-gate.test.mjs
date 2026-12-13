// Run locally: node .github/scripts/grade-gate.test.mjs
import assert from "node:assert/strict";
import { evaluate } from "./grade-gate.mjs";

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);
const c = (body, assoc = "OWNER") => ({ body, author_association: assoc });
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
t("CLEAN after NEEDS_WORK at same head passes",
  evaluate(HEAD, [c(seat(HEAD, "**NEEDS_WORK**")), c(seat(HEAD, "**CLEAN**"))]), true);
t("CLEAN pending fails", evaluate(HEAD, [c(seat(HEAD, "**CLEAN** pending CI green"))]), false, /pending/);
t("CLEAN. pending (unbolded) fails", evaluate(HEAD, [c(seat(HEAD, "CLEAN pending CI"))]), false, /pending/);
t("no comment fails", evaluate(HEAD, []), false, /no verdict/);
t("unrelated comment fails", evaluate(HEAD, [c("looks good")]), false, /no verdict/);
t("unbolded CLEAN passes (follows the merge gate grep)", evaluate(HEAD, [c(seat(HEAD, "CLEAN."))]), true);
t("verdict from a non-collaborator is ignored", evaluate(HEAD, [c(seat(HEAD, "**CLEAN**"), "NONE")]), false, /no verdict/);
t("withdrawal naming head with no verdict word fails",
  evaluate(HEAD, [c(seat(HEAD, "**CLEAN**")), c(`Withdrawn, head ${HEAD} changed`)]), false, /no verdict line/);
t("verdict word past 400 chars is not read",
  evaluate(HEAD, [c(`Seat evaluator verdict (${"x".repeat(420)}), head ${HEAD}: **CLEAN**`)]), false);
t("bad head sha fails", evaluate("nope", []), false, /head SHA/);
console.log(`all ${n} passed`);
