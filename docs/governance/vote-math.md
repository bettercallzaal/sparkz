# Hearth governance: vote math (draft for Zaal's decision, ORD-1721)

DRAFT. This is a proposal for how a Hearth proposal vote could be counted, written for Zaal
to decide. Nothing here is final until Zaal says so. The floor number in particular is still
his pick.

The module is pure: it takes ballots and returns a tally. It reads no chain and holds no
keys; the caller reads each voter's OG and ZOR balances (read-only) and passes them in.

## Process this draft counts for

As written up in ORD-1721: a Hearth is presented at the Monday fractal, then a 7-day Yes/No
vote runs, weighted by OG plus ZOR. It passes when Yes beats No and the turnout floor is met.
Zaal keeps a public pilot veto, with a reason line.

## Two separate numbers

| Number | Made of | Used for |
|---|---|---|
| Turnout | OG only, summed over every counted voter (Yes and No) | Compared with the floor. Nothing else. |
| Yes total, No total | OG plus ZOR per voter | Decide pass or fail. Nothing else. |

ZOR never counts toward turnout, so a large ZOR holder cannot meet the floor alone.

## Rules in this draft

1. Only Yes and No exist. A ballot with any other choice (for example "abstain") is ignored
   entirely: no turnout, no weight, and it does not use up the voter's one vote. It is
   reported as `invalidIgnored`. ORD-1721 does not say abstain counts, so it does not.
2. One vote per signed-in person. If a voter appears twice, the first valid ballot stands and
   the rest are ignored (reported as `duplicatesIgnored`).
3. Counting is exact. Each OG or ZOR weight is converted on its own (never as a float sum)
   to a whole number of millionths and held as a BigInt; sums and comparisons use BigInt, so nothing
   rounds afterwards. Weights may be fractional. A negative, NaN or infinite weight counts as
   zero. A weight above 1,000,000,000 (1e9) units per ballot is refused with a RangeError.
   So is a weight that is not exactly a whole number of millionths (more than 6 decimal
   places, or a double too coarse to tell it apart): it is rejected, never rounded silently.
4. The floor must be a finite, non-negative whole number of OG; anything else throws a
   RangeError, so a bad setting cannot silently let a vote pass. Floor met means turnout is
   greater than or equal to the floor. 1,000 OG is the working default, pending Zaal's pick.
5. Order of outcomes: vetoed, then below_floor, then tie, then failed or passed.
6. A tie does not pass. Yes must beat No.
7. A vote below the floor does not pass, even when Yes leads.

## Outcomes

`vetoed`, `below_floor`, `tie`, `failed`, `passed`. The Hearth page would show plain words
and the raw counts; no percentages on public pages.

## Not in this draft

Proposal UI, the 7-day clock, the onchain balance reads, and storing each vote and result.

## Files

The vote module and its test file, both in the lib folder of the Sparkz source.
