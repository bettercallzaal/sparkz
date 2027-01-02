// Hearth proposals: the plain rules around the vote (ORD-1743). Pure except publicVoterCode.
// Counting itself is lib/governance-vote.ts (PR 549); this file never re-counts.
import { createHmac } from "node:crypto";
import { tally, type Ballot, type Tally } from "@/lib/governance-vote";

/** The pilot veto is Zaal's alone (ORD-1721), not every admin. Zaal's Farcaster FID. */
export const PILOT_VETO_FID = 19640;
export const canVeto = (fid: number | null | undefined): boolean => fid === PILOT_VETO_FID;

export const VOTE_DAYS = 7;
export const VOTE_MS = VOTE_DAYS * 24 * 60 * 60 * 1000;

export type ProposalStatus = "proposed" | "voting" | "passed" | "not_passed" | "vetoed";

/**
 * Zaal, 31 Dec: a Hearth is unofficial until it is voted in. It goes by the last vote that
 * finished, so proposing an Official Hearth again changes nothing until that vote ends.
 * Null when the votes could not be read: say nothing rather than call it unofficial.
 */
export function officialStanding(votes: readonly { status: ProposalStatus; created_at: string }[] | null): "Official" | "Unofficial" | null {
  if (!votes) return null;
  const ended = votes.filter((v) => v.status !== "proposed" && v.status !== "voting");
  const last = ended.sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return last?.status === "passed" ? "Official" : "Unofficial";
}

export interface Proposal {
  id: string;
  hearth_id: string;
  proposed_by: string;
  status: ProposalStatus;
  opens_at: string | null;
  closes_at: string | null;
  turnout_floor: number;
  result: PublicResult | null;
  decided_at: string | null;
  veto_reason: string | null;
  vetoed_by: string | null;
  created_at: string;
}

/** What is saved when a vote ends. Totals only: no names, no addresses. */
export interface PublicResult {
  yes: number;
  no: number;
  ogTurnout: number;
  floor: number;
  floorMet: boolean;
  voters: number;
  outcome: Tally["outcome"];
}

// Zaal's words for each state, as the Hearth shows them.
const LABELS: Record<ProposalStatus, string> = {
  proposed: "Proposed",
  voting: "Voting open",
  passed: "Passed",
  not_passed: "Not passed",
  vetoed: "Vetoed",
};
export const proposalLabel = (s: ProposalStatus): string => LABELS[s];

/**
 * Who can propose. Rule from the "Sparkz governance: what's best" page (decision 1, a pick
 * that Zaal has not overruled): any ZAO member who has earned Respect, meaning the verified
 * wallet holds some OG or ZOR. Admins (ADMIN_FIDS and ADMIN_ADDRESSES) always can.
 */
export function canPropose(who: { admin: boolean; og: number; zor: number }): boolean {
  return who.admin || who.og > 0 || who.zor > 0;
}

export function closesAt(openedAt: Date): Date {
  return new Date(openedAt.getTime() + VOTE_MS);
}

export function isDue(p: Pick<Proposal, "status" | "closes_at">, now: Date): boolean {
  return p.status === "voting" && p.closes_at !== null && now.getTime() >= Date.parse(p.closes_at);
}

/** "3 days 4 hours left", "5 hours left", "less than an hour left", or "Voting has closed". */
export function timeLeft(closes: string | null, now: Date): string {
  if (!closes) return "";
  const ms = Date.parse(closes) - now.getTime();
  if (!(ms > 0)) return "Voting has closed";
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 1) return "less than an hour left";
  const d = Math.floor(hours / 24);
  const h = hours % 24;
  const part = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (d === 0) return `${part(h, "hour")} left`;
  return h === 0 ? `${part(d, "day")} left` : `${part(d, "day")} ${part(h, "hour")} left`;
}

/** Server-only secret for ballot codes. No default: while it is unset or short, there are no codes. */
export function receiptSecret(env: Record<string, string | undefined> = process.env): string | null {
  const s = env.SPARKZ_VOTE_RECEIPT_SECRET;
  return s && s.length >= 16 ? s : null;
}

/**
 * A receipt code for one voter on one proposal: an HMAC with a server secret, so it cannot
 * be worked out from a voter id (those can be enumerated) and cannot be tied to a person
 * without the secret. The voter is shown their own code after voting. Null with no secret.
 */
export function publicVoterCode(voterId: string, proposalId: string, secret: string | null = receiptSecret()): string | null {
  if (!secret) return null;
  return createHmac("sha256", secret).update(`sparkz-hearth-vote:${proposalId}:${voterId}`).digest("hex").slice(0, 10);
}

/**
 * What a voter is told after a vote is recorded. With no receipt (no secret set on the
 * server) the vote still counts, so say that plainly instead of saying nothing.
 */
export function voteRecordedWords(choice: unknown, receipt: unknown): { text: string; code: string | null } {
  const picked = choice === "yes" ? " You voted Yes." : choice === "no" ? " You voted No." : "";
  const code = typeof receipt === "string" && /^[0-9a-f]{10}$/.test(receipt) ? receipt : null;
  if (!code) return { text: `Vote recorded.${picked} Ballot codes are not switched on yet, so there is no code to keep.`, code: null };
  return { text: `Vote recorded.${picked} Keep your ballot code. It is shown once, and it is how you find your vote in the count below.`, code };
}

export interface StoredVote {
  voter_id: string;
  choice: string;
  og: number | string;
  zor: number | string;
}

export function toBallots(rows: readonly StoredVote[]): Ballot[] {
  return rows.map((r) => ({
    voterId: r.voter_id,
    choice: r.choice as Ballot["choice"],
    og: Number(r.og),
    zor: Number(r.zor),
  }));
}

export function resultOf(rows: readonly StoredVote[], floor: number, vetoed = false): PublicResult {
  const t = tally(toBallots(rows), { floor, vetoed });
  return { yes: t.yes, no: t.no, ogTurnout: t.ogTurnout, floor: t.floor, floorMet: t.floorMet, voters: t.ballots, outcome: t.outcome };
}

/** Plain-words line for the public page. Counts only, never a percentage. */
export function resultWords(r: PublicResult): string {
  const n = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const base = `Yes ${n(r.yes)}, No ${n(r.no)}. ${n(r.ogTurnout)} OG took part; ${n(r.floor)} OG are needed.`;
  switch (r.outcome) {
    case "passed": return `${base} More Yes than No, with enough OG taking part.`;
    case "failed": return `${base} More No than Yes.`;
    case "tie": return `${base} Yes and No are equal, so it did not pass.`;
    case "below_floor": return `${base} Not enough OG took part yet.`;
    case "vetoed": return `${base} Zaal used the pilot veto.`;
  }
}
