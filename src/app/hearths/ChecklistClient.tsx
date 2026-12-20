"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  CHECK_ITEMS,
  CHECK_LABELS,
  filterChecklist,
  type CheckFilter,
  type CheckItem,
  type ChecklistRow,
} from "@/lib/hearth-checklist-shared";

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" className="mx-auto h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// One tap cycles a filter: any, has it, missing it.
const NEXT: Record<"any" | "has" | "missing", "any" | "has" | "missing"> = { any: "has", has: "missing", missing: "any" };

export default function ChecklistClient({
  rows,
  failed,
  partial = false,
}: {
  rows: ChecklistRow[];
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
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Hearth checklist</h1>
      {failed ? (
        <p className="mt-3 text-sm text-muted">The list could not be read just now. Try again soon.</p>
      ) : (
        <p className="mt-1 text-sm text-muted">
          {rows.length} Hearths. {ideas} still ideas with no Empire. Tap a filter: has it, then missing it.
        </p>
      )}
      {!failed && partial && (
        <p className="mt-2 text-sm text-muted">Only part of the directory could be read, so some Hearths are missing here.</p>
      )}

      <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Filters">
        {CHECK_ITEMS.map((k) => {
          const state = filter[k] ?? "any";
          return (
            <button
              key={k}
              onClick={() => cycle(k)}
              aria-pressed={state !== "any"}
              className={`min-h-11 rounded-full border px-3.5 py-1 text-sm sm:min-h-0 sm:px-3 sm:text-xs ${
                state === "any" ? "border-border bg-card text-muted" : "border-accent bg-accent/15 text-accent"
              }`}
            >
              {state === "missing" ? `No ${CHECK_LABELS[k]}` : CHECK_LABELS[k]}
            </button>
          );
        })}
      </div>
      {!failed && <p className="mt-2 text-xs text-muted">Showing {shown.length}</p>}

      {/* relative keeps the sr-only cells inside this scroller, so a phone stays 375px wide. */}
      <div className="relative mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted">
              <th className="py-2 pr-3 font-medium">Hearth</th>
              {CHECK_ITEMS.map((k) => (
                <th key={k} className="px-1 py-2 text-center font-medium">
                  {CHECK_LABELS[k]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.slug} className="border-b border-border/60 align-top">
                <td className="py-2 pr-3">
                  <Link href={`/c/${r.slug}`} className="font-medium hover:underline">
                    {r.name}
                  </Link>
                  <div className="text-xs text-muted">{r.note}</div>
                </td>
                {CHECK_ITEMS.map((k) => {
                  const href = r.checks[k];
                  return (
                    <td key={k} className="px-1 py-2 text-center">
                      {href ? (
                        <a
                          href={href}
                          {...(href.startsWith("https://") ? { target: "_blank", rel: "noreferrer" } : {})}
                          aria-label={`${r.name}: ${CHECK_LABELS[k]}`}
                          className="inline-flex text-accent"
                        >
                          <CheckIcon />
                        </a>
                      ) : (
                        <span className="sr-only">no {CHECK_LABELS[k]}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
