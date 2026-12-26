export interface FractalContribution {
  pr_number: number;
  title: string;
  url: string;
  merged_at: string;
  operator: string;
  agent: string | null;
  hearth_id: string | null;
  closed_issue_numbers: number[] | null;
  bounty_url: string | null;
  bounty_status: "paid" | "unfunded" | null;
  non_code_work: string | null;
  provenance_missing: boolean;
}

export interface OperatorContributions {
  operator: string;
  pullRequests: FractalContribution[];
  nonCodeWork: string[];
}

const WALLET_ADDRESS = /(?:0x[a-f\d]{40}|\b[1-9A-HJ-NP-Za-km-z]{32,44}\b|\b(?:bc1|tb1)[ac-hj-np-z02-9]{11,71}\b|\b[13][a-km-zA-HJ-NP-Z1-9]{25,34}\b)/i;
const WALLET_ADDRESSES = new RegExp(WALLET_ADDRESS.source, "gi");
export const containsWalletAddress = (value: string): boolean => WALLET_ADDRESS.test(value);

/** Remove wallet identifiers before a record is used in any public-card output. */
export function redactWalletAddresses(value: string | null | undefined): string | null {
  if (!value) return null;
  const safe = value.replace(WALLET_ADDRESSES, "").replace(/\s{2,}/g, " ").trim();
  return safe || null;
}

/** Treat the operator field as a display name, never as an identity/address field. */
export function displayOperatorName(value: string | null | undefined): string | null {
  return redactWalletAddresses(value);
}

export function isRepositoryContributionRevoked(
  record: { repo: string; repo_id: number | null },
  revoked: { repo: string; repo_id: number }[],
): boolean {
  return revoked.some((repository) => record.repo_id != null
    ? repository.repo_id === record.repo_id
    : repository.repo === record.repo);
}

export function isContributionAfterRepublication(
  record: { repo_id: number | null; repo: string; merged_at: string },
  repositories: readonly { repo_id: number; repo: string; revoked?: boolean; updated_at?: string }[],
): boolean {
  const access = repositories.find((repository) => record.repo_id != null
    ? repository.repo_id === record.repo_id
    : repository.repo === record.repo);
  return !access?.updated_at || Date.parse(record.merged_at) > Date.parse(access.updated_at);
}

export function normalizeOperatorFilter(value: string | string[] | undefined): string {
  // Repeated operator parameters use the first value.
  const first = Array.isArray(value) ? value[0] : value;
  return displayOperatorName(first?.slice(0, 200)) ?? "";
}

export function groupRecentContributions<T extends FractalContribution>(
  records: T[],
  now: Date,
  days = 7,
): OperatorContributions[] {
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
  const groups = new Map<string, OperatorContributions>();

  for (const record of records) {
    const mergedAt = Date.parse(record.merged_at);
    if (!Number.isFinite(mergedAt) || mergedAt < cutoff || mergedAt > now.getTime()) continue;
    // Missing provenance means the operator may be an automatic GitHub-login
    // fallback rather than a supplied nickname or Farcaster display name.
    if (record.provenance_missing) continue;
    const operator = displayOperatorName(record.operator);
    if (!operator) continue;
    const key = operator.toLocaleLowerCase();
    if (!key) continue;
    let group = groups.get(key);
    if (!group) {
      group = { operator, pullRequests: [], nonCodeWork: [] };
      groups.set(key, group);
    }
    const safeRecord = {
      ...record,
      operator,
      title: redactWalletAddresses(record.title) ?? "Contribution",
      url: containsWalletAddress(record.url) ? "" : record.url,
      agent: redactWalletAddresses(record.agent),
      bounty_url: record.bounty_url && containsWalletAddress(record.bounty_url) ? null : record.bounty_url,
      non_code_work: redactWalletAddresses(record.non_code_work),
    };
    group.pullRequests.push(safeRecord);
    const work = safeRecord.non_code_work;
    if (work && !group.nonCodeWork.includes(work)) group.nonCodeWork.push(work);
  }

  return [...groups.values()].sort((a, b) => a.operator.localeCompare(b.operator));
}
