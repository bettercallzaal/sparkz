// Database side of the Hearth vote (migration 0021). Service-role client only; every caller
// has already checked the session. Server-side use only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_TURNOUT_FLOOR_OG } from "@/lib/governance-vote";
import { isDue, publicVoterCode, resultOf, type Proposal, type StoredVote } from "@/lib/hearth-proposals";

export { DEFAULT_TURNOUT_FLOOR_OG };

export async function loadProposals(sb: SupabaseClient, hearthId: string): Promise<Proposal[]> {
  const { data, error } = await sb.from("hearth_proposals").select("*").eq("hearth_id", hearthId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Proposal[];
}

export async function loadVotes(sb: SupabaseClient, proposalId: string): Promise<StoredVote[]> {
  const { data, error } = await sb.from("hearth_votes").select("voter_id,choice,og,zor").eq("proposal_id", proposalId).order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as StoredVote[];
}

/**
 * Close a vote whose seven days are over and save the result. Idempotent: the update only
 * matches a row still in 'voting', so two readers cannot write two results.
 */
export async function finalizeIfDue(sb: SupabaseClient, p: Proposal, now: Date): Promise<Proposal> {
  if (!isDue(p, now)) return p;
  const votes = await loadVotes(sb, p.id);
  const result = resultOf(votes, p.turnout_floor);
  const status = result.outcome === "passed" ? "passed" : "not_passed";
  const { data, error } = await sb
    .from("hearth_proposals")
    .update({ status, result, decided_at: now.toISOString() })
    .eq("id", p.id)
    .eq("status", "voting")
    .select();
  if (error) throw error;
  const row = (data as Proposal[] | null)?.[0];
  if (row) return row;
  const { data: fresh, error: e2 } = await sb.from("hearth_proposals").select("*").eq("id", p.id).maybeSingle();
  if (e2) throw e2;
  return (fresh as Proposal | null) ?? p;
}

export interface PublicProposal {
  id: string;
  status: Proposal["status"];
  created_at: string;
  opens_at: string | null;
  closes_at: string | null;
  decided_at: string | null;
  turnout_floor: number;
  veto_reason: string | null;
  vetoed_by_admin: boolean;
  result: Proposal["result"];
  /** Live count while voting is open; the saved result afterwards. */
  tally: ReturnType<typeof resultOf>;
  /** Every ballot: a short code and the choice. No address and no per-ballot OG or ZOR weight (balances are public on-chain, so an exact pair could be matched to a wallet). Weights appear only in the tally totals. */
  ballots: { code: string | null; choice: string; at?: string }[];
}

/** The public record: what anyone can read to check the count. No wallets, no identities. */
export async function publicRecord(sb: SupabaseClient, hearthId: string, now: Date): Promise<PublicProposal[]> {
  const list = await loadProposals(sb, hearthId);
  const out: PublicProposal[] = [];
  for (const raw of list) {
    const p = await finalizeIfDue(sb, raw, now);
    const votes = await loadVotes(sb, p.id);
    out.push({
      id: p.id,
      status: p.status,
      created_at: p.created_at,
      opens_at: p.opens_at,
      closes_at: p.closes_at,
      decided_at: p.decided_at,
      turnout_floor: p.turnout_floor,
      veto_reason: p.veto_reason,
      vetoed_by_admin: p.status === "vetoed",
      result: p.result,
      tally: resultOf(votes, p.turnout_floor, p.status === "vetoed"),
      ballots: votes.map((v) => ({ code: publicVoterCode(v.voter_id, p.id), choice: v.choice })),
    });
  }
  return out;
}
