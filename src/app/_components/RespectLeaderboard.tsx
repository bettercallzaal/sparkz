import type { RespectLeaderboardResult } from "@/lib/respect-leaderboard";

const PREVIEW_COUNT = 5;

export default function RespectLeaderboard({
  result,
  dataUnavailable,
}: {
  result: RespectLeaderboardResult | null;
  dataUnavailable: boolean;
}) {
  const people = result?.people ?? [];
  const preview = people.slice(0, PREVIEW_COUNT);
  const remaining = people.slice(PREVIEW_COUNT);

  return (
    <section>
      <h2 className="mb-1 text-sm font-medium">Respect leaderboard</h2>
      <p className="mb-3 text-xs text-muted">
        OG Respect{result?.includeZor ? " and ZOR" : " only; ZOR is not counted here"}.
        {" "}Each total is the sum of up to three Ethereum wallet addresses the crew member has publicly verified.
      </p>
      {dataUnavailable || result?.allUnavailable ? (
        <p className="mb-3 rounded-lg border border-dashed border-border p-4 text-sm text-muted">
          Respect totals are unavailable right now.
        </p>
      ) : null}
      {result && result.noAddressCount > 0 && (
        <p className="mb-3 text-xs text-muted">
          {result.noAddressCount} crew {result.noAddressCount === 1 ? "member has" : "members have"} no verified Ethereum wallet address and {result.noAddressCount === 1 ? "is" : "are"} unranked.
        </p>
      )}
      {dataUnavailable ? null : people.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted">
          {result?.noAddressCount ? "No crew members with verified addresses to rank." : "No auto-likes crew to rank yet."}
        </p>
      ) : (
        <>
          <div className={`mb-1 grid gap-2 px-4 text-[10px] uppercase tracking-wide text-muted ${result?.includeZor ? "grid-cols-[1.25rem_minmax(0,1fr)_4.5rem_4.5rem]" : "grid-cols-[1.25rem_minmax(0,1fr)_6rem]"}`}>
            <span aria-hidden="true" />
            <span>Farcaster username</span>
            <span className="text-right">OG</span>
            {result?.includeZor && <span className="text-right">ZOR</span>}
          </div>
          <ol className="space-y-1.5 text-sm">
            {preview.map((person, index) => <LeaderRow key={`${person.name}-${index}`} person={person} includeZor={result?.includeZor ?? false} />)}
          </ol>
          {remaining.length > 0 && (
            <details className="mt-2">
              <summary className="min-h-11 cursor-pointer py-3 text-sm text-muted hover:text-foreground">
                View all ({people.length})
              </summary>
              <ol className="space-y-1.5 text-sm">
                {remaining.map((person, index) => <LeaderRow key={`${person.name}-${index + PREVIEW_COUNT}`} person={person} includeZor={result?.includeZor ?? false} />)}
              </ol>
            </details>
          )}
        </>
      )}
      {result?.notCheckedCount ? (
        <p className="mt-2 text-xs text-muted">
          {result.notCheckedCount} more crew members were not checked; this page reads at most 50 people.
        </p>
      ) : null}
    </section>
  );
}

function LeaderRow({
  person,
  includeZor,
}: {
  person: RespectLeaderboardResult["people"][number];
  includeZor: boolean;
}) {
  return (
    <li className={`grid min-w-0 items-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5 ${includeZor ? "grid-cols-[1.25rem_minmax(0,1fr)_4.5rem_4.5rem]" : "grid-cols-[1.25rem_minmax(0,1fr)_6rem]"}`}>
      <span className="w-5 shrink-0 text-right text-xs text-muted">{person.rank ?? "-"}</span>
      <span className="min-w-0 flex-1 truncate">@{person.name}</span>
      {person.status === "unavailable" || person.ogTotal === null ? (
        <span className={includeZor ? "col-span-2 text-right text-xs text-muted" : "text-right text-xs text-muted"}>unavailable</span>
      ) : (
        <>
          <span className="text-right text-xs text-muted">{person.ogTotal.toLocaleString()}</span>
          {includeZor && <span className="text-right text-xs text-muted">{person.zorTotal?.toLocaleString() ?? "unavailable"}</span>}
        </>
      )}
    </li>
  );
}
