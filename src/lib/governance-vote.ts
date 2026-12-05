// Hearth governance vote math (ORD-1721, spec in docs/governance/vote-math.md).
// Pure: no database, no chain, no keys. The caller reads each voter's OG and ZOR
// balances (read-only) and passes them in; this module only counts.
//
// Two numbers are kept apart on purpose:
//   - turnout: OG only, summed over every counted voter, Yes and No alike. It is
//     compared with the turnout floor and nothing else.
//   - Yes and No totals: OG plus ZOR per voter. They decide pass or fail and nothing else.

export type Choice = "yes" | "no";

export interface Ballot {
  /** One vote per person: the signed-in identity (for example "fid:19640" or "acct:<id>"). */
  voterId: string;
  choice: Choice;
  /** OG held when the vote was recorded. Read-only from chain. */
  og: number;
  /** ZOR held when the vote was recorded. Read-only from chain. */
  zor: number;
}

/** Zaal's pick is still open (ORD-1721); 1,000 OG is the working default. */
export const DEFAULT_TURNOUT_FLOOR_OG = 1000;

export type Outcome =
  | "vetoed" //        Zaal's public pilot veto, with a reason
  | "below_floor" //   turnout under the floor: does not pass, whatever Yes and No say
  | "tie" //           Yes equals No: does not pass, Yes must beat No
  | "failed" //        No beats Yes
  | "passed"; //       floor met and Yes beats No

export interface Tally {
  ballots: number;
  duplicatesIgnored: number;
  /** Ballots whose choice is not exactly "yes" or "no" (for example "abstain"). Not counted anywhere. */
  invalidIgnored: number;
  /** OG only, all counted voters. Not part of Yes or No. */
  ogTurnout: number;
  floor: number;
  floorMet: boolean;
  /** OG plus ZOR. */
  yes: number;
  no: number;
  outcome: Outcome;
}

// Weights may be fractional (token balances can be). A bad weight (negative, NaN, Infinity)
// counts as zero rather than throwing, so one malformed read cannot flip a vote.
function weight(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n > MAX_WEIGHT) throw new RangeError(`weight ${n} is above the cap of ${MAX_WEIGHT}`);
  return n;
}

// Sums stay exact only while they are safe integers. A weight above this cap is refused
// (not clamped), and a running total that leaves the safe range throws, so rounding can
// never turn a Yes win into a tie.
export const MAX_WEIGHT = Math.floor(Number.MAX_SAFE_INTEGER / 4);

function safe(total: number): number {
  if (total > Number.MAX_SAFE_INTEGER) throw new RangeError("vote total is too large to count exactly");
  return total;
}

// The floor must be a finite, non-negative whole number of OG. Anything else throws, so a
// bad setting cannot silently let a vote pass (a negative floor would pass a zero-OG vote).
function checkFloor(floor: number): number {
  if (!Number.isInteger(floor) || floor < 0) {
    throw new RangeError(`turnout floor must be a finite, non-negative integer, got ${floor}`);
  }
  return floor;
}

export function tally(
  ballots: readonly Ballot[],
  opts: { floor?: number; vetoed?: boolean } = {},
): Tally {
  const floor = checkFloor(opts.floor ?? DEFAULT_TURNOUT_FLOOR_OG);
  const seen = new Set<string>();
  let duplicatesIgnored = 0;
  let invalidIgnored = 0;
  let ogTurnout = 0;
  let yes = 0;
  let no = 0;
  let counted = 0;
  for (const b of ballots) {
    // Only Yes and No exist. Anything else (an "abstain" from outside the type) is ignored
    // entirely: no turnout, no weight, and it does not use up the voter's one vote.
    if (b.choice !== "yes" && b.choice !== "no") {
      invalidIgnored++;
      continue;
    }
    if (seen.has(b.voterId)) {
      duplicatesIgnored++; // first vote stands
      continue;
    }
    seen.add(b.voterId);
    counted++;
    const og = weight(b.og);
    const total = og + weight(b.zor);
    ogTurnout = safe(ogTurnout + og);
    if (b.choice === "yes") yes = safe(yes + total);
    else no = safe(no + total);
  }
  const floorMet = ogTurnout >= floor;
  let outcome: Outcome;
  if (opts.vetoed) outcome = "vetoed";
  else if (!floorMet) outcome = "below_floor";
  else if (yes === no) outcome = "tie";
  else outcome = yes > no ? "passed" : "failed";
  return { ballots: counted, duplicatesIgnored, invalidIgnored, ogTurnout, floor, floorMet, yes, no, outcome };
}
