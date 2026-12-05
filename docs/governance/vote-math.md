# Hearth governance: vote math (ORD-1721)

Spec for how a Hearth proposal vote is counted. The code is `src/lib/governance-vote.ts`;
the tests are `src/lib/governance-vote.test.ts`. The module is pure: it takes ballots and
returns a tally. It reads no chain and holds no keys; the caller reads each voter's OG and
ZOR balances (read-only) and passes them in.

## Process (approved by Zaal, Dec 5)

A Hearth is presented at the Monday fractal, then a 7-day Yes/No vote runs, weighted by OG
plus ZOR. It passes when the turnout floor is met and Yes beats No. Zaal keeps a public
pilot veto, with a reason line. Zoostr is the first run.

## Two separate numbers

| Number | Made of | Used for |
|---|---|---|
| Turnout | OG only, summed over every counted voter (Yes and No) | Compared with the floor. Nothing else. |
| Yes total, No total | OG plus ZOR per voter | Decide pass or fail. Nothing else. |

ZOR never counts toward turnout. A large ZOR holder cannot meet the floor alone.

## Rules

1. One vote per signed-in person. If a voter appears twice, the first ballot stands and the
   rest are ignored (reported as `duplicatesIgnored`).
2. Floor met means turnout is greater than or equal to the floor (exactly at the floor is met).
3. Floor: 1,000 OG is the working default. The final number is an open pick for Zaal
   (ORD-1721, Quick pick); change `DEFAULT_TURNOUT_FLOOR_OG` or pass `floor`.
4. Order of outcomes: vetoed, then below_floor, then tie, then failed or passed.
5. A tie does not pass. Yes must beat No.
6. A vote below the floor does not pass, even when Yes leads.
7. A bad weight (negative, NaN, Infinity) counts as zero.

## Outcomes

`vetoed`, `below_floor`, `tie`, `failed`, `passed`. The Hearth page shows plain words and the
raw counts; no percentages on public pages.

## Not in this PR

Proposal UI, the 7-day clock, the onchain balance reads, and storing each vote and result.
Those are the later PRs in ORD-1721.
