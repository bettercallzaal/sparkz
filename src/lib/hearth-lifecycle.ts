import { isPublicReview } from "@/lib/sanitize";

// The lifecycle of a Hearth (migration 0021) and the one rule that says what each state
// may show. Every public read of a Hearth, by slug or by id, asks hearthVisibility; no
// route decides on its own.
export const LIFECYCLES = ["draft", "proposed", "approved", "not_passed", "withdrawn"] as const;
export type HearthLifecycle = (typeof LIFECYCLES)[number];

// The part of a Hearth row the rule reads. `lifecycle` is absent on a database that has
// not run migration 0021 yet; the review flag in metadata answers for it until then.
export type LifecycleRow = { lifecycle?: unknown; metadata?: unknown };

export function isLifecycle(value: unknown): value is HearthLifecycle {
  return typeof value === "string" && (LIFECYCLES as readonly string[]).includes(value);
}

// The state of a Hearth. A stored value wins. An unknown stored value is a draft (default
// deny). No stored value falls back to the review flag: unreviewed or approved is
// approved, anything else is a draft.
export function lifecycleOf(row: LifecycleRow): HearthLifecycle {
  const stored = row.lifecycle;
  if (stored !== undefined && stored !== null) return isLifecycle(stored) ? stored : "draft";
  return isPublicReview(row.metadata) ? "approved" : "draft";
}

export interface HearthVisibility {
  lifecycle: HearthLifecycle;
  // The Hearth page body. Proposed is readable by anyone; the other hidden states only
  // by a manager (the maker or an admin).
  page: boolean;
  // Name and bio on a link preview or image. Never for a hidden state, even for a manager.
  preview: boolean;
  // Sparks, backers and other data reads, and actions such as boost.
  data: boolean;
  // Directory, search, activity and the sitemap.
  listed: boolean;
  // Search engines may index the page.
  indexable: boolean;
  // The page carries the "up for a vote" banner.
  banner: "vote" | null;
}

const HIDDEN: Omit<HearthVisibility, "lifecycle" | "page" | "data"> = {
  preview: false,
  listed: false,
  indexable: false,
  banner: null,
};

export function hearthVisibility(row: LifecycleRow, viewer: { manager: boolean } | null = null): HearthVisibility {
  const lifecycle = lifecycleOf(row);
  const manager = viewer?.manager === true;
  switch (lifecycle) {
    case "approved":
      return { lifecycle, page: true, preview: true, data: true, listed: true, indexable: true, banner: null };
    case "proposed":
      return { lifecycle, page: true, preview: true, data: manager, listed: false, indexable: false, banner: "vote" };
    default:
      return { lifecycle, ...HIDDEN, page: manager, data: manager };
  }
}

// In a public list, search or the sitemap.
export function isListedHearth(row: LifecycleRow): boolean {
  return hearthVisibility(row).listed;
}

// A public data read (sparks, backers, boost) may answer for this Hearth.
export function isPublicData(row: LifecycleRow): boolean {
  return hearthVisibility(row).data;
}
