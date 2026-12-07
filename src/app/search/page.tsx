import type { Metadata } from "next";
import Link from "next/link";
import Avatar from "@/app/_components/Avatar";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import { hearthLogo } from "@/lib/hearth-logo";
import { hearthStatusLabel } from "@/lib/hearth-status";
import { searchHearths, searchQuerySchema, SEARCH_MAX, type HearthSearchResult } from "@/lib/hearth-search";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Search Hearths - Sparkz",
  description: "Search ZAO Hearths by name and description.",
};

interface SearchPageProps {
  searchParams: Promise<{ q?: string | string[] }>;
}

type Outcome =
  | { kind: "empty" }
  | { kind: "invalid" }
  | { kind: "error" }
  | { kind: "results"; q: string; items: HearthSearchResult[] };

async function run(raw: string | string[] | undefined): Promise<Outcome> {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined || value.trim() === "") return { kind: "empty" };
  const parsed = searchQuerySchema.safeParse(value);
  if (!parsed.success) return { kind: "invalid" };
  try {
    // A failed read of who blocked the viewer throws into the catch: an error, never results.
    const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
    const blocked = unionSets(blockedByMe, blockedBy);
    return { kind: "results", q: parsed.data, items: await searchHearths(parsed.data, blocked) };
  } catch (err: unknown) {
    console.error("[sparkz:search]", err);
    return { kind: "error" };
  }
}

// Server-rendered search: a plain GET form, so it works without JavaScript and a search
// can be shared as a link (/search?q=...).
export default async function SearchPage({ searchParams }: SearchPageProps) {
  const { q } = await searchParams;
  const outcome = await run(q);
  const current = outcome.kind === "results" ? outcome.q : (Array.isArray(q) ? q[0] : q) ?? "";

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">Search Hearths</h1>

      <form action="/search" method="get" role="search" className="glass mb-5 flex gap-2 p-3">
        <label htmlFor="hearth-search" className="sr-only">
          Search Hearths by name or description
        </label>
        <input
          id="hearth-search"
          name="q"
          type="search"
          defaultValue={current.slice(0, SEARCH_MAX)}
          maxLength={SEARCH_MAX}
          placeholder="Search by name or description"
          className="min-h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 py-2 text-base sm:min-h-0 sm:text-sm"
        />
        <button type="submit" className="btn-spark min-h-11 shrink-0 rounded-md px-4 text-sm sm:min-h-0 sm:py-2">
          Search
        </button>
      </form>

      {outcome.kind === "invalid" && (
        <p className="text-sm text-red-400">Keep the search under {SEARCH_MAX} characters.</p>
      )}
      {outcome.kind === "error" && (
        <p className="text-sm text-red-400">Search is not working right now. Try again in a moment.</p>
      )}
      {outcome.kind === "results" && outcome.items.length === 0 && (
        <p className="py-10 text-center text-sm text-muted">
          No Hearths match &ldquo;{outcome.q}&rdquo;.{" "}
          <Link href="/explore" className="text-accent-3 hover:underline">
            Browse them all
          </Link>
          .
        </p>
      )}
      {outcome.kind === "results" && outcome.items.length > 0 && (
        <ul className="space-y-2" aria-label="Search results">
          {outcome.items.map((h) => (
            <li key={h.id}>
              <Link href={`/c/${h.slug}`} className="glass glass-hover flex items-start gap-3 p-4">
                <Avatar name={h.name} image={hearthLogo(h)} className="h-10 w-10 text-sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{h.name}</span>
                    <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-accent">
                      {hearthStatusLabel(h.status)}
                    </span>
                  </div>
                  {h.bio && <p className="mt-1 line-clamp-2 text-xs text-muted">{h.bio}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
