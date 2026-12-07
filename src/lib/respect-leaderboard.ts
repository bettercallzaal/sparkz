export interface RespectLeaderInput {
  name: string;
  total: number;
}

export interface RespectLeader extends RespectLeaderInput {
  rank: number;
}

export const MAX_RESPECT_PEOPLE = 50;
export const MAX_RESPECT_ADDRESSES_PER_PERSON = 3;

export interface RespectCandidate {
  name: string;
  /** Null means the verified-address lookup failed; an empty list means no verified address. */
  addresses: readonly string[] | null;
  /** Server-only Farcaster identity, deliberately absent from the result. */
  fid: number;
}

export interface RespectBalanceSource {
  read(wallet: string): Promise<{ og: number; zor?: number }>;
}

export interface RespectLeaderboardResult {
  people: {
    name: string;
    ogTotal: number | null;
    zorTotal?: number | null;
    rank: number | null;
    status: "available" | "unavailable";
  }[];
  noAddressCount: number;
  notCheckedCount: number;
  allUnavailable: boolean;
  includeZor: boolean;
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

/** Read verified addresses in parallel and rank people by the sum of their on-chain balances. */
export async function buildRespectLeaderboard(
  candidates: readonly RespectCandidate[],
  source: RespectBalanceSource,
  options: { includeZor: boolean; peopleCap?: number; addressesPerPerson?: number },
): Promise<RespectLeaderboardResult> {
  const peopleCap = options.peopleCap ?? MAX_RESPECT_PEOPLE;
  const addressesPerPerson = options.addressesPerPerson ?? MAX_RESPECT_ADDRESSES_PER_PERSON;
  if (!Number.isInteger(peopleCap) || peopleCap < 0) throw new RangeError("peopleCap must be a non-negative integer");
  if (!Number.isInteger(addressesPerPerson) || addressesPerPerson < 0) {
    throw new RangeError("addressesPerPerson must be a non-negative integer");
  }

  const selected = candidates.slice(0, peopleCap);
  const noAddressCount = selected.filter((person) => person.addresses?.length === 0).length;
  const lookupUnavailable = selected
    .filter((person) => person.addresses === null)
    .map((person) => ({ name: person.name, ogTotal: null, ...(options.includeZor ? { zorTotal: null } : {}), rank: null, status: "unavailable" as const }));
  const withAddresses = selected
    .filter((person): person is RespectCandidate & { addresses: readonly string[] } => person.addresses !== null && person.addresses.length > 0)
    .map((person) => ({ ...person, addresses: [...new Set(person.addresses)].slice(0, addressesPerPerson) }));

  const outcomes = await Promise.all(withAddresses.map(async (person) => {
    const balances = await Promise.allSettled(person.addresses.map((address) => source.read(address)));
    if (balances.some((balance) => balance.status === "rejected")) {
      return { name: person.name, ogTotal: null, ...(options.includeZor ? { zorTotal: null } : {}), rank: null, status: "unavailable" as const };
    }
    const values = balances.map((balance) => (balance as PromiseFulfilledResult<{ og: number; zor?: number }>).value);
    if (values.some((value) => !Number.isFinite(value.og) || value.og < 0)) {
      return { name: person.name, ogTotal: null, ...(options.includeZor ? { zorTotal: null } : {}), rank: null, status: "unavailable" as const };
    }
    if (options.includeZor && values.some((value) => value.zor === undefined || !Number.isFinite(value.zor) || value.zor < 0)) {
      return { name: person.name, ogTotal: null, zorTotal: null, rank: null, status: "unavailable" as const };
    }
    return {
      name: person.name,
      ogTotal: values.reduce((sum, value) => sum + value.og, 0),
      ...(options.includeZor ? { zorTotal: values.reduce((sum, value) => sum + value.zor!, 0) } : {}),
      rank: null,
      status: "available" as const,
    };
  }));

  const rankedIndexes = outcomes
    .map((person, index) => ({ person, index }))
    .filter((entry) => entry.person.status === "available" && entry.person.ogTotal !== null)
    .sort((a, b) => b.person.ogTotal! - a.person.ogTotal! || a.index - b.index);
  const ranks = new Map<number, number>();
  let rank = 0;
  let previousTotal: number | null | undefined;
  rankedIndexes.forEach(({ person, index }, sortedIndex) => {
    if (person.ogTotal !== previousTotal) rank = sortedIndex + 1;
    previousTotal = person.ogTotal;
    ranks.set(index, rank);
  });
  const people = outcomes
    .map((person, index) => person.status === "available" ? { ...person, rank: ranks.get(index) ?? null } : person)
    .sort((a, b) => (a.status === "available" ? 0 : 1) - (b.status === "available" ? 0 : 1) ||
      (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER))
    .concat(lookupUnavailable);
  const failedCount = people.filter((person) => person.status === "unavailable").length;
  return {
    people,
    noAddressCount,
    notCheckedCount: Math.max(0, candidates.length - selected.length),
    allUnavailable: people.length > 0 && failedCount === people.length,
    includeZor: options.includeZor,
  };
}
