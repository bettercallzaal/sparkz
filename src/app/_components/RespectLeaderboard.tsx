import type { RespectLeaderboardResult } from "@/lib/respect-leaderboard";

const PREVIEW_COUNT = 5;

export default function RespectLeaderboard({
  result,
  lookupFailed,
}: {
  result: RespectLeaderboardResult | null;
  lookupFailed: boolean;
}) {
  const people = result?.people ?? [];
  const preview = people.slice(0, PREVIEW_COUNT);
  const remaining = people.slice(PREVIEW_COUNT);

  return (
    <section>
      <h2 className="mb-1 text-sm font-medium">OG Respect</h2>
      <p className="mb-3 text-xs text-muted">On-chain balance on Optimism. ZOR is not included.</p>
      {lookupFailed ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted">
          Respect totals are unavailable right now.
        </p>
      ) : (
        <>
          {result?.allUnavailable && (
            <p className="mb-3 rounded-lg border border-dashed border-border p-4 text-sm text-muted">
              Respect totals are unavailable right now.
            </p>
          )}
          {result && result.noWalletCount > 0 && (
            <p className="mb-3 text-xs text-muted">
              {result.noWalletCount} publicly listed {result.noWalletCount === 1 ? "person has" : "people have"} no known wallet and are not ranked.
            </p>
          )}
          {people.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted">
              No publicly listed people with a known wallet to rank.
            </p>
          ) : (
            <>
              <ol className="space-y-1.5 text-sm">
                {preview.map((person, index) => <LeaderRow key={`${person.name}-${index}`} person={person} />)}
              </ol>
              {remaining.length > 0 && (
                <details className="mt-2">
                  <summary className="min-h-11 cursor-pointer py-3 text-sm text-muted hover:text-foreground">
                    View all ({people.length})
                  </summary>
                  <ol className="space-y-1.5 text-sm">
                    {remaining.map((person, index) => <LeaderRow key={`${person.name}-${index + PREVIEW_COUNT}`} person={person} />)}
                  </ol>
                </details>
              )}
            </>
          )}
          {result?.notCheckedCount ? (
            <p className="mt-2 text-xs text-muted">
              {result.notCheckedCount} more wallet-linked people were not checked; this page reads at most 50 wallets.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

function LeaderRow({
  person,
}: {
  person: RespectLeaderboardResult["people"][number];
}) {
  return (
    <li className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5">
      <span className="w-5 shrink-0 text-right text-xs text-muted">{person.rank ?? "-"}</span>
      <span className="min-w-0 flex-1 truncate">{person.name}</span>
      <span className="shrink-0 text-xs text-muted">
        {person.status === "unavailable" || person.total === null
          ? "unavailable"
          : `${person.total.toLocaleString()} OG`}
      </span>
    </li>
  );
}
