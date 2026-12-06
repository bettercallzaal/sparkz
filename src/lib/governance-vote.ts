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

// Counting is exact. Each weight is converted ONCE, per term (never as a float sum), to a
// BigInt number of millionths; sums and comparisons are BigInt, so nothing rounds afterwards.
// A weight that is not exactly a whole number of millionths (for example 1e9 - 1e-7, which a
// double cannot tell from 1e9 after scaling) is refused, never rounded silently. Weights may be fractional (token balances can be). A bad weight (negative,
// NaN, Infinity) counts as zero rather than throwing, so one malformed read cannot flip a
// vote. A weight above MAX_WEIGHT is refused, which keeps the intake step exact too.
const SCALE = 6;
const UNIT = 10 ** SCALE;
export const MAX_WEIGHT = 1_000_000_000; // 1e9 units per ballot, per token

function weight(n: number): bigint {
  if (!Number.isFinite(n) || n <= 0) return 0n;
  if (n > MAX_WEIGHT) throw new RangeError(`weight ${n} is above the cap of ${MAX_WEIGHT}`);
  const m = Math.round(n * UNIT);
  // Round trip: n must be exactly the double nearest to m millionths, else it was rounded.
  if (m / UNIT !== n) throw new RangeError(`weight ${n} is not exactly representable in millionths`);
  return BigInt(m);
}

const out = (n: bigint): number => Number(n) / UNIT;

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
  let ogTurnout = 0n;
  let yes = 0n;
  let no = 0n;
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
    ogTurnout += og;
    if (b.choice === "yes") yes += total;
    else no += total;
  }
  const floorMet = ogTurnout >= BigInt(floor) * BigInt(UNIT);
  let outcome: Outcome;
  if (opts.vetoed) outcome = "vetoed";
  else if (!floorMet) outcome = "below_floor";
  else if (yes === no) outcome = "tie";
  else outcome = yes > no ? "passed" : "failed";
  return {
    ballots: counted,
    duplicatesIgnored,
    invalidIgnored,
    ogTurnout: out(ogTurnout),
    floor,
    floorMet,
    yes: out(yes),
    no: out(no),
    outcome,
  };
}
