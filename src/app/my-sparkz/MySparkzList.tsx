"use client";

import { useState } from "react";
import Link from "next/link";
import HitPic from "@/app/_components/HitPic";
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

export default function MySparkzList({ query, drift }: MySparkzListProps & { drift: React.ReactNode }) {
  const apiUrl = `/api/me/sparkz${mySparkzHref(query).slice("/my-sparkz".length)}`;
  const state = useMeList<MySpark, Meta>(apiUrl);

  // Counts do not depend on the chip, so keep the last ones while the next chip loads
  // (state from the previous render, the pattern React documents for this).
  const fresh = state.kind === "ready" ? state.meta?.counts : undefined;
  const [counts, setCounts] = useState<MySparkzCounts | undefined>(fresh);
  if (fresh && fresh !== counts) setCounts(fresh);

  return (
    <main className={state.kind === "signed-out" ? "pg pg-split" : "pg"}>
      <div className={state.kind === "signed-out" ? "pg-words" : "mine-top"}>
      <MeListHeader title="My Sparkz" blurb="Your Sparks, and the Hearth each one lives in." />

      {state.kind === "signed-out" && <SignInPrompt what="your Sparkz" />}
      {state.kind !== "signed-out" && <Filters query={query} counts={counts} />}

      {state.kind === "loading" && <p className="pg-lead">Loading your Sparkz...</p>}
      {state.kind === "error" && <LoadError />}
      {state.kind === "ready" &&
        (state.rows.length === 0 ? <EmptyList query={query} /> : (
          <ul className="hits">
            {state.rows.map((r) => (
              <SparkRow key={r.key} row={r} />
            ))}
          </ul>
        ))}
      </div>
      {state.kind === "signed-out" && drift}
    </main>
  );
}

function Filters({ query, counts }: { query: MySparkzQuery; counts: MySparkzCounts | undefined }) {
  return (
    <div className="mine-bar">
      <nav aria-label="Filter by kind" className="min-w-0">
        <ul className="mine-words">
          {MY_SPARKZ_FILTERS.map((f) => {
            const on = f.value === query.kind;
            const n = counts?.[f.value];
            return (
              <li key={f.value}>
                <Link
                  href={mySparkzHref({ ...query, kind: f.value })}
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
          {MY_SPARKZ_SORTS.map((s) => {
            const on = s.value === query.sort;
            return (
              <li key={s.value}>
                <Link
                  href={mySparkzHref({ ...query, sort: s.value })}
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

function EmptyList({ query }: MySparkzListProps) {
  const empty = emptyStateFor(query.kind);
  return (
    <div className="mine-empty">
      <p>{empty.text}</p>
      <div>
        <Link href={empty.cta.href} className="btn-spark">
          {empty.cta.label}
        </Link>
        {query.kind !== "all" && (
          <Link
            href={mySparkzHref({ ...query, kind: "all" })}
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

function SparkRow({ row }: { row: MySpark }) {
  const action = nextAction(row);
  const date = formatSparkDate(row.at);
  const detail = rowDetail(row);
  const open = row.bounty?.state === "open" || row.status === "live";
  // A boost row's title is the Hearth itself, so the second line does not repeat it.
  const where = row.kind === "boost" ? null : row.hearth.name;

  return (
    <li className="mine-spark">
      <HitPic image={row.hearth.logo} />
      <div className="min-w-0 flex-1">
        <Link href={row.hearth.href} className="hit-name">
          {row.title}
        </Link>
        <p className="hit-row">
          <b>{KIND_LABEL[row.kind]}</b>
          {where && <span>{where}</span>}
          {date && <time dateTime={row.at}>{date}</time>}
        </p>
        <p className={open ? "text-accent" : "text-muted"}>{detail}</p>
      </div>
      <div className="mine-act">
        {action.type === "share" ? (
          <ShareButton path={action.path} text={action.text} />
        ) : action.external ? (
          <a
            href={action.href}
            target="_blank"
            rel="noreferrer"
            className="pg-btn"
            aria-label={`${action.label}: ${row.title} (opens poidh.xyz)`}
          >
            {action.label}
          </a>
        ) : (
          <Link href={action.href} className="pg-btn" aria-label={`${action.label} ${row.hearth.name}`}>
            {action.label}
          </Link>
        )}
      </div>
    </li>
  );
}
