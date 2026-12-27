"use client";

// The List or Cards switch above the Home page's projects, and the element whose data-view
// says which of the two is showing (Showcase.tsx renders both, CSS shows one). The choice
// lives in this device's localStorage and nowhere else. Every visitor starts on the list.

import { useSyncExternalStore, type ReactNode } from "react";
import { PROJECTS_VIEW_BOOT, PROJECTS_VIEW_KEY, parseProjectsView, type ProjectsView as View } from "@/lib/projects-view";

// This visit's choice. Kept here as well so the switch still works when the browser
// refuses to store anything; the next visit then starts on the list again.
let chosen: View | null = null;
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

function current(): View {
  if (chosen) return chosen;
  try {
    return parseProjectsView(window.localStorage.getItem(PROJECTS_VIEW_KEY));
  } catch {
    return "list";
  }
}

function choose(view: View): void {
  chosen = view;
  try {
    window.localStorage.setItem(PROJECTS_VIEW_KEY, view);
  } catch {
    // Storage is blocked or full: the choice holds for this visit only.
  }
  listeners.forEach((fn) => fn());
}

const BUTTON = "inline-flex min-h-11 min-w-20 cursor-pointer items-center justify-center rounded-md px-4 text-sm font-medium text-muted";

export default function ProjectsView({ children }: { children: ReactNode }) {
  // The server and the first client render say "list"; the inline script below has already
  // set data-view for a Cards visitor, so nothing moves when React catches up.
  const view = useSyncExternalStore(subscribe, current, () => "list" as View);
  return (
    <div data-view={view} suppressHydrationWarning className="group/pv">
      <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: PROJECTS_VIEW_BOOT }} />
      <div className="mb-3 flex justify-end">
        <div role="group" aria-label="Show projects as" className="inline-flex gap-1 rounded-lg border border-border bg-card p-1">
          <button
            type="button"
            aria-pressed={view === "list"}
            onClick={() => choose("list")}
            className={`${BUTTON} group-data-[view=list]/pv:bg-accent group-data-[view=list]/pv:text-black`}
          >
            List
          </button>{" "}
          <button
            type="button"
            aria-pressed={view === "cards"}
            onClick={() => choose("cards")}
            className={`${BUTTON} group-data-[view=cards]/pv:bg-accent group-data-[view=cards]/pv:text-black`}
          >
            Cards
          </button>
        </div>
      </div>
      {children}
    </div>
  );
}
