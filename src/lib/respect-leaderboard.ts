export interface RespectLeaderInput {
  name: string;
  total: number;
}

export interface RespectLeader extends RespectLeaderInput {
  rank: number;
}

export const MAX_RESPECT_WALLETS = 50;

export interface RespectCandidate {
  name: string;
  wallet: string | null;
  /** Server-only deduplication key. It is deliberately absent from the result. */
  backerId?: string;
}

export interface OgRespectSource {
  read(wallet: string): Promise<number>;
}

export interface RespectLeaderboardResult {
  people: { name: string; total: number | null; rank: number | null; status: "available" | "unavailable" }[];
  noWalletCount: number;
  notCheckedCount: number;
  allUnavailable: boolean;
}

/** Rank by descending total; equal totals share a rank and keep their input order. */
export function rankRespectLeaders(people: readonly RespectLeaderInput[]): RespectLeader[] {
  const sorted = people
    .map((person, index) => ({ ...person, index }))
    .sort((a, b) => b.total - a.total || a.index - b.index);
  let rank = 0;
  let previousTotal: number | undefined;
  return sorted.map((person, index) => {
    if (person.total !== previousTotal) rank = index + 1;
    previousTotal = person.total;
    return { name: person.name, total: person.total, rank };
  });
}

export function splitRespectLeaderboard(people: readonly RespectLeader[], cap = 5) {
  if (!Number.isInteger(cap) || cap < 0) throw new RangeError("cap must be a non-negative integer");
  return { preview: people.slice(0, cap), remaining: people.slice(cap) };
}

/** Resolve only the capped wallet set; balance failures remain visible as unavailable. */
export async function buildRespectLeaderboard(
  candidates: readonly RespectCandidate[],
  source: OgRespectSource,
  cap = MAX_RESPECT_WALLETS,
): Promise<RespectLeaderboardResult> {
  if (!Number.isInteger(cap) || cap < 0) throw new RangeError("cap must be a non-negative integer");

  const distinct = new Map<string, RespectCandidate>();
  for (const candidate of candidates) {
    const key = candidate.wallet?.toLowerCase() ?? candidate.backerId ?? `${candidate.name}:${distinct.size}`;
    if (!distinct.has(key)) distinct.set(key, candidate);
  }
  const people = [...distinct.values()];
  const withWallet = people.filter((person): person is RespectCandidate & { wallet: string } => Boolean(person.wallet));
  const readSet = withWallet.slice(0, cap);
  const settled = await Promise.allSettled(readSet.map((person) => source.read(person.wallet)));
  const available: RespectLeaderInput[] = [];
  const unavailable: RespectLeaderboardResult["people"] = [];

  settled.forEach((result, index) => {
    const person = readSet[index];
    if (!person) return;
    if (result.status === "fulfilled" && Number.isFinite(result.value) && result.value >= 0) {
      available.push({ name: person.name, total: result.value });
    } else {
      unavailable.push({ name: person.name, total: null, rank: null, status: "unavailable" });
    }
  });

  const ranked = rankRespectLeaders(available).map((person) => ({ ...person, status: "available" as const }));
  return {
    people: [...ranked, ...unavailable],
    noWalletCount: people.filter((person) => !person.wallet).length,
    notCheckedCount: Math.max(0, withWallet.length - readSet.length),
    allUnavailable: readSet.length > 0 && unavailable.length === readSet.length,
  };
}
