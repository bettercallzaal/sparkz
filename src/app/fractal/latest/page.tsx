import type { Metadata } from "next";
import Link from "next/link";
import { getServiceClient } from "@/lib/supabase/server";
import { containsWalletAddress, groupRecentContributions, isContributionAfterRepublication, isRepositoryContributionRevoked, normalizeOperatorFilter, redactWalletAddresses, type FractalContribution } from "@/lib/fractal-latest";
import { PUBLIC_REVIEW_FILTER } from "@/lib/sanitize";
import { httpsHref } from "@/lib/safe-href";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { isBlockedHearth } from "@/lib/moderation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Latest Fractal | Sparkz",
  description: "This week's operator card for the ZAO Fractal.",
};

type HearthRow = { id: string; name: string; slug: string; owner_fid: number | null; owner_wallet: string | null };
type Props = { searchParams: Promise<{ operator?: string | string[] }> };

export default async function LatestFractalPage({ searchParams }: Props) {
  const params = await searchParams;
  const filter = normalizeOperatorFilter(params.operator);
  const now = new Date();
  const cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const db = getServiceClient();
  const { data, error } = await db
    .from("contribution_records")
    .select("repo, repo_id, pr_number, title, url, merged_at, operator, agent, hearth_id, closed_issue_numbers, bounty_url, bounty_status, non_code_work, provenance_missing")
    .eq("repo_visibility", "public")
    .gte("merged_at", cutoff)
    .order("merged_at", { ascending: false });
  if (error) throw new Error("Could not load this week's contribution records");

  const { data: revokedRepositories, error: revokedError } = await db
    .from("repository_contribution_access")
    .select("repo_id, repo, revoked, updated_at");
  if (revokedError) throw new Error("Could not load repository contribution access");
  const repositoryAccess = (revokedRepositories ?? []) as { repo_id: number; repo: string; revoked: boolean; updated_at: string }[];
  const revoked = repositoryAccess.filter((repository) => repository.revoked);
  // Enforce revocation at read time too: cleanup can fail, and a delivery already
  // in flight can finish after the revocation handler deletes existing rows.
  const records = ((data ?? []) as (FractalContribution & { repo: string; repo_id: number | null })[])
    .filter((record) => !isRepositoryContributionRevoked(record, revoked) && isContributionAfterRepublication(record, repositoryAccess))
    .map(({ repo: _repo, repo_id: _repoId, ...record }) => record);
  const referencedHearthIds = [...new Set(records.flatMap((record) => record.hearth_id ? [record.hearth_id] : []))];
  let hearthById = new Map<string, HearthRow>();
  if (referencedHearthIds.length) {
    const { data: hearths, error: hearthError } = await db
      .from("hearths")
      .select("id, name, slug, owner_fid, owner_wallet")
      .in("id", referencedHearthIds)
      .or(PUBLIC_REVIEW_FILTER);
    if (hearthError) throw new Error("Could not load contribution Hearths");
    hearthById = new Map(((hearths ?? []) as HearthRow[]).map((hearth) => [hearth.id, hearth]));
  }
  // Keep Hearth-less records, and discard records whose Hearth is absent or not public.
  const blocked = await viewerBlockedOwners({ throwOnError: true });
  const publicRecords = records.filter((record) => {
    if (!record.hearth_id) return true;
    const hearth = hearthById.get(record.hearth_id);
    return !!hearth && !isBlockedHearth(hearth, blocked);
  });
  const grouped = groupRecentContributions(publicRecords, now);
  const visible = filter
    ? grouped.filter((group) => group.operator.toLocaleLowerCase() === filter.toLocaleLowerCase())
    : grouped;
  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-8 sm:py-12">
      <header className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted">ZAO Fractal</p>
        <h1 className="text-2xl font-semibold sm:text-3xl">Weekly Operator Card</h1>
        <p className="text-sm leading-relaxed text-muted">Merged work from the last seven days.</p>
      </header>

      {visible.length === 0 ? (
        <section className="glass rounded-2xl p-5 sm:p-6">
          <h2 className="font-medium">{filter ? `No public contribution records for ${filter}` : "No public contribution records yet"}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {filter ? "Try another operator or clear the filter to see this week's public records." : "This card fills in as merged pull requests from verified public repositories are recorded."}
          </p>
        </section>
      ) : (
        <div className="space-y-4">
          {visible.map((group) => (
            <article key={group.operator} className="glass rounded-2xl p-4 sm:p-5">
              <h2 className="text-lg font-semibold">{group.operator}</h2>
              <ul className="mt-3 space-y-3">
                {group.pullRequests.map((pr) => {
                  const hearth = pr.hearth_id ? hearthById.get(pr.hearth_id) : undefined;
                  return (
                    <li key={`${pr.url}`} className="border-t border-white/10 pt-3 first:border-0 first:pt-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                        <span>PR #{pr.pr_number}</span>
                        {pr.agent && <span className="rounded-full bg-white/10 px-2 py-0.5">Agent: {pr.agent}</span>}
                        {pr.bounty_url && httpsHref(pr.bounty_url) && (
                          <Link href={httpsHref(pr.bounty_url)!} target="_blank" rel="noreferrer">
                            {pr.bounty_status === "paid" ? "paid" : "unfunded"}
                          </Link>
                        )}
                      </div>
                      {pr.url ? (
                        <Link href={pr.url} target="_blank" rel="noreferrer" className="mt-1 inline-block font-medium text-accent-3 hover:underline">
                          {pr.title}
                        </Link>
                      ) : <p className="mt-1 font-medium">{pr.title}</p>}
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                        {hearth && !containsWalletAddress(hearth.slug) && (
                          <Link href={`/c/${hearth.slug}`} className="hover:text-foreground">
                            Hearth: {redactWalletAddresses(hearth.name) ?? "Community"}
                          </Link>
                        )}
                        {!!pr.closed_issue_numbers?.length && <span>Issues: {pr.closed_issue_numbers.map((issue) => `#${issue}`).join(", ")}</span>}
                      </div>
                      {pr.non_code_work && <p className="mt-2 text-sm text-muted">Non-code work: {pr.non_code_work}</p>}
                    </li>
                  );
                })}
              </ul>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
