import type { Metadata } from "next";
import Link from "next/link";
import HearthDrift from "@/app/_components/HearthDrift";
import HitPic from "@/app/_components/HitPic";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import { hearthLogo } from "@/lib/hearth-logo";
import { searchHearths, searchQuerySchema, SEARCH_MAX, type HearthSearchResult } from "@/lib/hearth-search";
import "../pages.css";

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
    <main className="pg pg-top">
      <h1>Search Hearths</h1>

      <form action="/search" method="get" role="search" className="pg-search">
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
        />
        <button type="submit" className="btn-spark shrink-0">
          Search
        </button>
      </form>

      {outcome.kind === "empty" && (
        <>
          <p className="pg-lead">
            Type a name, or{" "}
            <Link href="/explore" className="pg-link">
              browse them all
            </Link>
            .
          </p>
          <HearthDrift across />
        </>
      )}
      {outcome.kind === "invalid" && (
        <p className="pg-lead pg-bad">Keep the search under {SEARCH_MAX} characters.</p>
      )}
      {outcome.kind === "error" && (
        <p className="pg-lead pg-bad">Search is not working right now. Try again in a moment.</p>
      )}
      {outcome.kind === "results" && outcome.items.length === 0 && (
        <p className="pg-lead">
          No Hearths match &ldquo;{outcome.q}&rdquo;.{" "}
          <Link href="/explore" className="pg-link">
            Browse them all
          </Link>
          .
        </p>
      )}
      {outcome.kind === "results" && outcome.items.length > 0 && (
        <ul className="hits" aria-label="Search results">
          {outcome.items.map((h) => (
            <li key={h.id}>
              <Link href={`/c/${h.slug}`}>
                <HitPic image={hearthLogo(h)} />
                <span className="min-w-0">
                  <span className="hit-name">{h.name}</span>
                  {h.bio && <span className="hit-bio">{h.bio}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
