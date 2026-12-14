import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resultWords, proposalLabel, type PublicResult, type ProposalStatus } from "@/lib/hearth-proposals";

const panel = readFileSync(new URL("./_components/HearthVotePanel.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("./c/[slug]/page.tsx", import.meta.url), "utf8");

test("the Hearth page shows the vote panel, with the viewer's sign-in and admin state from the server", () => {
  assert.match(page, /<HearthVotePanel[\s\S]*?hearthId=\{hearth\.id\}/);
  assert.match(page, /signedIn=\{!!viewer\}/);
  assert.match(page, /admin=\{admin\}/);
});

test("the panel offers Propose this Hearth, Yes and No, and shows time left and the check-the-count list", () => {
  for (const text of ["Propose this Hearth", "Vote Yes", "Vote No", "timeLeft(", "Check the count", "Use the pilot veto"]) {
    assert.ok(panel.includes(text), text);
  }
});

test("the four statuses read as plain words and no public line carries a percentage", () => {
  const statuses: ProposalStatus[] = ["proposed", "voting", "passed", "vetoed"];
  assert.deepEqual(statuses.map(proposalLabel), ["Proposed", "Voting open", "Passed", "Vetoed"]);
  const base: PublicResult = { yes: 10, no: 4, ogTurnout: 1200, floor: 1000, floorMet: true, voters: 3, outcome: "passed" };
  for (const outcome of ["passed", "failed", "tie", "below_floor", "vetoed"] as const) {
    assert.ok(!resultWords({ ...base, outcome }).includes("%"), outcome);
  }
  assert.ok(!panel.includes("%"));
});

test("the veto button is for Zaal only and needs a reason", () => {
  assert.match(panel, /canVeto && \(live \|\| proposal\.status === "passed"\)/);
  assert.match(page, /canVeto=\{canVeto\(viewer\?\.fid\)\}/);
  assert.match(panel, /reason\.trim\(\)\.length < 5/);
});

test("the panel lists ballots with no code when none exists, and shows a voter their own code", () => {
  assert.ok(panel.includes('b.code ? `${b.code}: ` : ""'));
  assert.ok(panel.includes("json.data.receipt"));
  // The words come from the tested helper, the code gets its own line, and the voter's row is marked.
  assert.ok(panel.includes("voteRecordedWords(json.data.choice, json.data.receipt)"));
  assert.ok(panel.includes("Your ballot code:"));
  assert.ok(panel.includes("(your vote)"));
  // The code is never saved on the device: a shared browser would show the next person how you voted.
  assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(panel));
});

test("the check-the-count list shows choice and code only, never per-ballot OG or ZOR weights", () => {
  assert.ok(!/b\.og|b\.zor/.test(panel));
});
