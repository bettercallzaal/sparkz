"use client";

import { useState } from "react";
import Form from "next/form";
import Link from "next/link";
import Avatar from "@/app/_components/Avatar";
import { LoadError, MeListHeader, SignInPrompt, useMeList } from "@/app/_components/MeList";
import {
  MY_HEARTHS_FILTERS,
  MY_HEARTHS_SEARCH_MAX,
  MY_HEARTHS_SORTS,
  emptyStateFor,
  myHearthsHref,
  myHearthsSearch,
  rolesLine,
  type HearthPill,
  type MyHearthView,
  type MyHearthsCounts,
  type MyHearthsQuery,
} from "@/lib/my-hearths-view";
import { formatSparkDate } from "@/lib/my-sparkz-view";

interface MyHearthsListProps {
  query: MyHearthsQuery;
}

type Meta = { counts?: MyHearthsCounts };

const chipClass = (on: boolean) =>
  `inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors active:opacity-80 ${
    on ? "border-accent bg-accent/15 text-accent" : "border-border bg-card text-muted hover:border-accent/50"
  }`;

export default function MyHearthsList({ query }: MyHearthsListProps) {
  const state = useMeList<MyHearthView, Meta>(`/api/me/hearths${myHearthsSearch(query)}`);

  // Counts do not depend on the chip, so keep the last ones while the next chip loads
  // (state from the previous render, the pattern React documents for this).
  const fresh = state.kind === "ready" ? state.meta?.counts : undefined;
  const [counts, setCounts] = useState<MyHearthsCounts | undefined>(fresh);
  if (fresh && fresh !== counts) setCounts(fresh);

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-10">
      <MeListHeader title="My Hearths" blurb="The Hearths you own and the ones you help." />

      {/* Top 5 Hearths goes here, above the search and chips: the person's own picks
          (ORD-1038 plans it). Not built; nothing renders in this slot yet. */}

      {state.kind === "signed-out" && <SignInPrompt what="your Hearths" />}
      {state.kind !== "signed-out" && (
        <>
          <SearchBox query={query} />
          <Filters query={query} counts={counts} />
        </>
      )}

      {state.kind === "loading" && <p className="text-sm text-muted">Loading your Hearths...</p>}
      {state.kind === "error" && <LoadError />}
      {state.kind === "ready" &&
        (state.rows.length === 0 ? (
          <EmptyList query={query} />
        ) : (
          <ul className="space-y-2" aria-label="Your Hearths">
            {state.rows.map((h) => (
              <HearthRowItem key={h.slug} row={h} />
            ))}
          </ul>
        ))}
    </main>
  );
}

function SearchBox({ query }: MyHearthsListProps) {
  return (
    <Form action="/my-hearths" role="search" className="mb-3 flex gap-2" key={query.q}>
      <label htmlFor="my-hearths-search" className="sr-only">
        Search your Hearths by name or description
      </label>
      <input
        id="my-hearths-search"
        name="q"
        type="search"
        defaultValue={query.q}
        maxLength={MY_HEARTHS_SEARCH_MAX}
        placeholder="Search your Hearths"
        className="min-h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 py-2 text-base"
      />
      {/* Keep the chip and sort when searching; defaults stay out of the URL. */}
      {query.role !== "all" && <input type="hidden" name="role" value={query.role} />}
      {query.sort !== "activity" && <input type="hidden" name="sort" value={query.sort} />}
      <button type="submit" className="btn-spark min-h-11 shrink-0 rounded-md px-4 text-sm">
        Search
      </button>
    </Form>
  );
}

function Filters({ query, counts }: { query: MyHearthsQuery; counts: MyHearthsCounts | undefined }) {
  return (
    <>
      <nav aria-label="Filter by role" className="mb-3">
        <ul className="flex flex-wrap gap-2">
          {MY_HEARTHS_FILTERS.map((f) => {
            const on = f.value === query.role;
            const n = counts?.[f.value];
            return (
              <li key={f.value}>
                <Link
                  href={myHearthsHref({ ...query, role: f.value })}
                  aria-current={on ? "page" : undefined}
                  aria-label={n === undefined ? f.label : `${f.label}, ${n}`}
                  className={chipClass(on)}
                  scroll={false}
                >
                  {f.label}
                  {n !== undefined && <span className={on ? "text-accent" : "text-foreground/70"}>{n}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <nav aria-label="Sort" className="mb-5 flex items-center gap-2 text-sm">
        <span className="text-muted">Sort</span>
        <ul className="flex gap-1 rounded-full border border-border bg-card p-1">
          {MY_HEARTHS_SORTS.map((s) => {
            const on = s.value === query.sort;
            return (
              <li key={s.value}>
                <Link
                  href={myHearthsHref({ ...query, sort: s.value })}
                  aria-current={on ? "page" : undefined}
                  scroll={false}
                  className={`inline-flex min-h-11 items-center rounded-full px-3 ${
                    on ? "bg-accent/15 text-accent" : "text-muted hover:text-foreground"
                  }`}
                >
                  {s.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

function EmptyList({ query }: MyHearthsListProps) {
  const empty = emptyStateFor(query);
  return (
    <div className="rounded-lg border border-dashed border-border p-5 text-sm">
      <p className="mb-3 text-muted">{empty.text}</p>
      <div className="flex flex-wrap gap-2">
        <Link href={empty.cta.href} className="btn-spark inline-flex min-h-11 items-center rounded-lg px-4 text-sm">
          {empty.cta.label}
        </Link>
        {query.role !== "all" && (
          <Link
            href={myHearthsHref({ ...query, role: "all" })}
            scroll={false}
            className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm text-muted hover:border-accent"
          >
            Show all
          </Link>
        )}
      </div>
    </div>
  );
}

const PILL_CLASS: Record<HearthPill["tone"], string> = {
  lit: "bg-accent/15 text-accent",
  tokenized: "bg-accent-2/15 text-accent-2",
  pending: "border border-accent-3/40 text-accent-3",
  other: "bg-white/5 text-muted",
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function HearthRowItem({ row }: { row: MyHearthView }) {
  const date = formatSparkDate(row.last_activity);
  return (
    <li>
      <Link href={`/c/${row.slug}`} className="glass glass-hover flex min-h-16 items-start gap-3 p-3">
        <Avatar name={row.name} image={row.logo} className="h-11 w-11 shrink-0 text-base" />
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className="min-w-0 truncate font-medium">{row.name}</span>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wide ${PILL_CLASS[row.pill.tone]}`}
            >
              {row.pill.label}
            </span>
          </span>
          {row.description && <span className="block truncate text-xs text-muted">{row.description}</span>}
          <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted">
            <span className="text-foreground/80">{rolesLine(row.roles)}</span>
            <span>{plural(row.boosts, "boost")}</span>
            <span>{plural(row.backers, "backer")}</span>
            {date && <time dateTime={row.last_activity}>Active {date}</time>}
          </span>
        </span>
      </Link>
    </li>
  );
}
