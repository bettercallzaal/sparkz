"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import HitPic from "@/app/_components/HitPic";
import {
  CHECK_ITEMS,
  CHECK_LABELS,
  filterChecklist,
  type CheckFilter,
  type CheckItem,
  type ChecklistRow,
} from "@/lib/hearth-checklist-shared";
import "../pages.css";
import "../words.css";

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// One tap cycles a filter: any, has it, missing it.
const NEXT: Record<"any" | "has" | "missing", "any" | "has" | "missing"> = { any: "has", has: "missing", missing: "any" };

export default function ChecklistClient({
  rows,
  pictures,
  failed,
  partial = false,
}: {
  rows: ChecklistRow[];
  /** Each Hearth's picture by slug. */
  pictures: Record<string, string | null>;
  failed: boolean;
  partial?: boolean;
}) {
  const [filter, setFilter] = useState<CheckFilter>({});
  const shown = useMemo(() => filterChecklist(rows, filter), [rows, filter]);
  const ideas = rows.filter((r) => r.idea).length;

  function cycle(k: CheckItem) {
    setFilter((f) => {
      const next = NEXT[f[k] ?? "any"];
      const out = { ...f };
      if (next === "any") delete out[k];
      else out[k] = next;
      return out;
    });
  }

  return (
    <main className="pg pg-top">
      <h1>Hearth checklist</h1>
      <p className="pg-lead">
        {failed
          ? "The list could not be read just now. Try again soon."
          : `${rows.length} Hearths. ${ideas} still ideas with no Empire. Tap a word once for who has it, twice for who is missing it.`}
      </p>
      {!failed && partial && (
        <p className="pg-small">Only part of the directory could be read, so some Hearths are missing here.</p>
      )}

      <div className="check-words" role="group" aria-label="Filters">
        {CHECK_ITEMS.map((k) => {
          const state = filter[k] ?? "any";
          return (
            <button key={k} type="button" onClick={() => cycle(k)} aria-pressed={state !== "any"}>
              {state === "missing" ? `No ${CHECK_LABELS[k]}` : CHECK_LABELS[k]}
            </button>
          );
        })}
      </div>
      {!failed && <p className="pg-small" role="status">Showing {shown.length}</p>}

      <ul className="check-list">
        {shown.map((r) => (
          <li key={r.slug}>
            <Link href={`/c/${r.slug}`} tabIndex={-1} aria-hidden>
              <HitPic image={pictures[r.slug]} />
            </Link>
            <div className="min-w-0">
              <Link href={`/c/${r.slug}`} className="hit-name">
                {r.name}
              </Link>
              {CHECK_ITEMS.some((k) => r.checks[k]) ? (
                <p className="check-has">
                  {CHECK_ITEMS.map((k) => {
                    const href = r.checks[k];
                    return href ? (
                      <a
                        key={k}
                        href={href}
                        {...(href.startsWith("https://") ? { target: "_blank", rel: "noreferrer" } : {})}
                        aria-label={`${r.name}: ${CHECK_LABELS[k]}`}
                      >
                        <CheckIcon />
                        {CHECK_LABELS[k]}
                      </a>
                    ) : null;
                  })}
                </p>
              ) : (
                <p className="hit-bio">{r.note}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
