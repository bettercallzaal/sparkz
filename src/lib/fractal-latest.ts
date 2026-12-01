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
}

export interface OperatorContributions {
  operator: string;
  pullRequests: FractalContribution[];
  nonCodeWork: string[];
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
  return first?.trim().slice(0, 200) ?? "";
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
    const key = record.operator.trim().toLocaleLowerCase();
    if (!key) continue;
    let group = groups.get(key);
    if (!group) {
      group = { operator: record.operator, pullRequests: [], nonCodeWork: [] };
      groups.set(key, group);
    }
    group.pullRequests.push(record);
    const work = record.non_code_work?.trim();
    if (work && !group.nonCodeWork.includes(work)) group.nonCodeWork.push(work);
  }

  return [...groups.values()].sort((a, b) => a.operator.localeCompare(b.operator));
}
