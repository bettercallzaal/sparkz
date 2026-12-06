import { test } from "node:test";
import assert from "node:assert/strict";

const start = "2026-12-06T20:35:00Z";
const older = "2026-12-06T20:34:59Z";
const cases = [
  ["blocked backer is hidden even after opting in", "fid:42", start, true, "alice", true, null],
  ["blocked legacy handle is hidden", "@legacy", older, null, null, true, null],
  ["opt out masks a new boost", "fid:42", start, false, "alice", false, "a supporter"],
  ["opt in reveals an older boost", "fid:42", older, true, "alice", false, "@alice"],
  ["opt in reveals a new boost", "fid:42", start, true, "alice", false, "@alice"],
  ["unset preference masks an older boost", "fid:42", older, null, "alice", false, "a supporter"],
  ["unset preference shows a boost at the cutoff", "fid:42", start, null, "alice", false, "@alice"],
  ["unset preference shows a boost after the cutoff", "fid:42", "2026-12-06T20:36:00Z", null, "alice", false, "@alice"],
  ["missing Farcaster name masks an opted-in FID", "fid:42", start, true, null, false, "a supporter"],
  ["wallet-only boosters stay masked", "0x1234", start, true, null, false, "a supporter"],
  ["unlinked accounts stay masked", "acct:42", start, null, null, false, "a supporter"],
  ["legacy handles still show on older boosts", "@legacy", older, null, null, false, "@legacy"],
  ["explicit opt out masks a legacy handle", "@legacy", start, false, null, false, "a supporter"],
] as const;

for (const [name, backer_id, created_at, setting, username, blocked, expected] of cases) {
  test(name, async () => {
    const { backerName } = await import("./backer-name");
    assert.equal(backerName({ backer_id, created_at }, setting, username, start, blocked), expected);
  });
}
