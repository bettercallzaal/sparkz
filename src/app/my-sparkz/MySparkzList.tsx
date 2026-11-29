"use client";

import { useState } from "react";
import Link from "next/link";
import Avatar from "@/app/_components/Avatar";
import ShareButton from "@/app/_components/ShareButton";
import { LoadError, MeListHeader, SignInPrompt, useMeList } from "@/app/_components/MeList";
import type { MySpark } from "@/lib/my-sparkz";
import {
  KIND_LABEL,
  MY_SPARKZ_FILTERS,
  MY_SPARKZ_SORTS,
  emptyStateFor,
  formatSparkDate,
  mySparkzHref,
  nextAction,
  rowDetail,
  type MySparkzCounts,
  type MySparkzQuery,
} from "@/lib/my-sparkz-view";

// Type-only import of lib/my-sparkz: it pulls viem (token Spark check), which stays on
// the server. Everything this file runs comes from lib/my-sparkz-view.ts.

interface MySparkzListProps {
  query: MySparkzQuery;
}

type Meta = { counts?: MySparkzCounts };

const chipClass = (on: boolean) =>
  `inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors active:opacity-80 ${
    on ? "border-accent bg-accent/15 text-accent" : "border-border bg-card text-muted hover:border-accent/50"
  }`;

export default function MySparkzList({ query }: MySparkzListProps) {
  const apiUrl = `/api/me/sparkz${mySparkzHref(query).slice("/my-sparkz".length)}`;
  const state = useMeList<MySpark, Meta>(apiUrl);

  // Counts do not depend on the chip, so keep the last ones while the next chip loads
  // (state from the previous render, the pattern React documents for this).
  const fresh = state.kind === "ready" ? state.meta?.counts : undefined;
  const [counts, setCounts] = useState<MySparkzCounts | undefined>(fresh);
  if (fresh && fresh !== counts) setCounts(fresh);

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-10">
      <MeListHeader title="My Sparkz" blurb="Your Sparks, and the Hearth each one lives in." />

      {state.kind === "signed-out" && <SignInPrompt what="your Sparkz" />}
      {state.kind !== "signed-out" && <Filters query={query} counts={counts} />}

      {state.kind === "loading" && <p className="text-sm text-muted">Loading your Sparkz...</p>}
      {state.kind === "error" && <LoadError />}
      {state.kind === "ready" &&
        (state.rows.length === 0 ? <EmptyList query={query} /> : (
          <ul className="space-y-2">
            {state.rows.map((r) => (
              <SparkRow key={r.key} row={r} />
            ))}
          </ul>
        ))}
    </main>
  );
}

function Filters({ query, counts }: { query: MySparkzQuery; counts: MySparkzCounts | undefined }) {
  return (
    <>
      <nav aria-label="Filter by kind" className="mb-3">
        <ul className="flex flex-wrap gap-2">
          {MY_SPARKZ_FILTERS.map((f) => {
            const on = f.value === query.kind;
            const n = counts?.[f.value];
            return (
              <li key={f.value}>
                <Link
                  href={mySparkzHref({ ...query, kind: f.value })}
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
          {MY_SPARKZ_SORTS.map((s) => {
            const on = s.value === query.sort;
            return (
              <li key={s.value}>
                <Link
                  href={mySparkzHref({ ...query, sort: s.value })}
                  aria-current={on ? "page" : undefined}
                  scroll={false}
                  className={`inline-flex min-h-9 items-center rounded-full px-3 ${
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

function EmptyList({ query }: MySparkzListProps) {
  const empty = emptyStateFor(query.kind);
  return (
    <div className="rounded-lg border border-dashed border-border p-5 text-sm">
      <p className="mb-3 text-muted">{empty.text}</p>
      <div className="flex flex-wrap gap-2">
        <Link href={empty.cta.href} className="btn-spark inline-flex min-h-11 items-center rounded-lg px-4 text-sm">
          {empty.cta.label}
        </Link>
        {query.kind !== "all" && (
          <Link
            href={mySparkzHref({ ...query, kind: "all" })}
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

const actionClass =
  "inline-flex min-h-11 shrink-0 items-center rounded-md border border-border bg-card px-4 text-sm hover:border-accent active:bg-white/10";

function SparkRow({ row }: { row: MySpark }) {
  const action = nextAction(row);
  const date = formatSparkDate(row.at);
  const detail = rowDetail(row);
  const open = row.bounty?.state === "open" || row.status === "live";
  // A boost row's title is the Hearth itself, so the second line does not repeat it.
  const where = row.kind === "boost" ? null : row.hearth.name;

  return (
    <li className="glass flex items-start gap-3 p-3">
      <Avatar name={row.hearth.name} image={row.hearth.logo} className="h-11 w-11 text-base" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <Link href={row.hearth.href} className="min-w-0 truncate font-medium hover:underline">
            {row.title}
          </Link>
          <span className="shrink-0 rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted">
            {KIND_LABEL[row.kind]}
          </span>
        </div>
        <p className="truncate text-xs text-muted">
          {where && <span className="text-foreground/80">{where}</span>}
          {where && date && " · "}
          {date && <time dateTime={row.at}>{date}</time>}
        </p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className={`min-w-0 truncate text-xs ${open ? "text-accent" : "text-muted"}`}>{detail}</p>
          {action.type === "share" ? (
            <ShareButton path={action.path} text={action.text} />
          ) : action.external ? (
            <a
              href={action.href}
              target="_blank"
              rel="noreferrer"
              className={actionClass}
              aria-label={`${action.label}: ${row.title} (opens poidh.xyz)`}
            >
              {action.label}
            </a>
          ) : (
            <Link href={action.href} className={actionClass} aria-label={`${action.label} ${row.hearth.name}`}>
              {action.label}
            </Link>
          )}
        </div>
      </div>
    </li>
  );
}
