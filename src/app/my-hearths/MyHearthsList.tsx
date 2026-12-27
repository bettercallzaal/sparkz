"use client";

import { useState } from "react";
import Form from "next/form";
import Link from "next/link";
import HitPic from "@/app/_components/HitPic";
import { LoadError, MeListHeader, SignInPrompt, useMeList } from "@/app/_components/MeList";
import {
  MY_HEARTHS_FILTERS,
  MY_HEARTHS_SEARCH_MAX,
  MY_HEARTHS_SORTS,
  emptyStateFor,
  myHearthsHref,
  myHearthsSearch,
  rolesLine,
  type MyHearthView,
  type MyHearthsCounts,
  type MyHearthsQuery,
} from "@/lib/my-hearths-view";
import { formatSparkDate } from "@/lib/my-sparkz-view";

interface MyHearthsListProps {
  query: MyHearthsQuery;
}

type Meta = { counts?: MyHearthsCounts };

export default function MyHearthsList({ query, drift }: MyHearthsListProps & { drift: React.ReactNode }) {
  const state = useMeList<MyHearthView, Meta>(`/api/me/hearths${myHearthsSearch(query)}`);

  // Counts do not depend on the chip, so keep the last ones while the next chip loads
  // (state from the previous render, the pattern React documents for this).
  const fresh = state.kind === "ready" ? state.meta?.counts : undefined;
  const [counts, setCounts] = useState<MyHearthsCounts | undefined>(fresh);
  if (fresh && fresh !== counts) setCounts(fresh);

  return (
    <main className={state.kind === "signed-out" ? "pg pg-split" : "pg"}>
      <div className={state.kind === "signed-out" ? "pg-words" : "mine-top"}>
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

      {state.kind === "loading" && <p className="pg-lead">Loading your Hearths...</p>}
      {state.kind === "error" && <LoadError />}
      {state.kind === "ready" &&
        (state.rows.length === 0 ? (
          <EmptyList query={query} />
        ) : (
          <ul className="hits" aria-label="Your Hearths">
            {state.rows.map((h) => (
              <HearthRowItem key={h.slug} row={h} />
            ))}
          </ul>
        ))}
      </div>
      {state.kind === "signed-out" && drift}
    </main>
  );
}

function SearchBox({ query }: MyHearthsListProps) {
  return (
    <Form action="/my-hearths" role="search" className="pg-search" key={query.q}>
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
      />
      {/* Keep the chip and sort when searching; defaults stay out of the URL. */}
      {query.role !== "all" && <input type="hidden" name="role" value={query.role} />}
      {query.sort !== "activity" && <input type="hidden" name="sort" value={query.sort} />}
      <button type="submit" className="btn-spark shrink-0">
        Search
      </button>
    </Form>
  );
}

function Filters({ query, counts }: { query: MyHearthsQuery; counts: MyHearthsCounts | undefined }) {
  return (
    <div className="mine-bar">
      <nav aria-label="Filter by role" className="min-w-0">
        <ul className="mine-words">
          {MY_HEARTHS_FILTERS.map((f) => {
            const on = f.value === query.role;
            const n = counts?.[f.value];
            return (
              <li key={f.value}>
                <Link
                  href={myHearthsHref({ ...query, role: f.value })}
                  aria-current={on ? "page" : undefined}
                  aria-label={n === undefined ? f.label : `${f.label}, ${n}`}
                  scroll={false}
                >
                  {f.label}
                  {n !== undefined && <span>{n}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <nav aria-label="Sort" className="min-w-0">
        <ul className="mine-words">
          {MY_HEARTHS_SORTS.map((s) => {
            const on = s.value === query.sort;
            return (
              <li key={s.value}>
                <Link
                  href={myHearthsHref({ ...query, sort: s.value })}
                  aria-current={on ? "page" : undefined}
                  scroll={false}
                >
                  {s.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

function EmptyList({ query }: MyHearthsListProps) {
  const empty = emptyStateFor(query);
  return (
    <div className="mine-empty">
      <p>{empty.text}</p>
      <div>
        <Link href={empty.cta.href} className="btn-spark">
          {empty.cta.label}
        </Link>
        {query.role !== "all" && (
          <Link
            href={myHearthsHref({ ...query, role: "all" })}
            scroll={false}
            className="pg-btn"
          >
            Show all
          </Link>
        )}
      </div>
    </div>
  );
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function HearthRowItem({ row }: { row: MyHearthView }) {
  const date = formatSparkDate(row.last_activity);
  return (
    <li>
      <Link href={`/c/${row.slug}`}>
        <HitPic image={row.logo} />
        <span className="min-w-0">
          <span className="hit-name">{row.name}</span>
          {row.description && <span className="hit-bio">{row.description}</span>}
          <span className="hit-row">
            <b>{rolesLine(row.roles)}</b>
            <span className="capitalize">{row.pill.label}</span>
            <span>{plural(row.boosts, "boost")}</span>
            <span>{plural(row.backers, "backer")}</span>
            {date && <time dateTime={row.last_activity}>Active {date}</time>}
          </span>
        </span>
      </Link>
    </li>
  );
}
