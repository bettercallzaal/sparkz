// How the My Hearths tab filters, searches, counts, sorts and labels its rows. Pure and
// free of viem, so the page (a client component) imports it; lib/my-sparkz.ts decides
// which Hearths are the person's, and /api/me/hearths adds the counts below.
// Zaal, 29 Nov 2026 (ORD-1048 part 2, "Could be optimized"): every row read "yours, you
// back it - lit". Now: chips by role with counts, a search box, a sort, and a row with
// logo, one-line description, boosts, backers, last activity and a status pill.
// The filter lives in the URL (?role=&q=&sort=) so a view can be shared.

import { z } from "zod";
import { backerStats } from "@/lib/backer-stats";
import { hearthLogo } from "@/lib/hearth-logo";
import { hearthStatusLabel } from "@/lib/hearth-status";
import type { HearthRow, MyHearth, MyHearthRole } from "@/lib/my-sparkz";

export const MY_HEARTHS_FILTERS = [
  { value: "all", label: "All" },
  { value: "owner", label: "Yours" },
  { value: "backer", label: "You back" },
  { value: "team", label: "On the team" },
] as const;

export type MyHearthsFilter = (typeof MY_HEARTHS_FILTERS)[number]["value"];

export const MY_HEARTHS_SORTS = [
  { value: "activity", label: "Last activity" },
  { value: "name", label: "Name" },
] as const;

export type MyHearthsSort = (typeof MY_HEARTHS_SORTS)[number]["value"];

export const MY_HEARTHS_SEARCH_MAX = 80;

const FILTER_VALUES = MY_HEARTHS_FILTERS.map((f) => f.value) as [MyHearthsFilter, ...MyHearthsFilter[]];
const SORT_VALUES = MY_HEARTHS_SORTS.map((s) => s.value) as [MyHearthsSort, ...MyHearthsSort[]];

export const myHearthsQuerySchema = z.object({
  role: z.enum(FILTER_VALUES).default("all"),
  sort: z.enum(SORT_VALUES).default("activity"),
  // Trimmed, then capped; an empty box is no search.
  q: z.string().trim().max(MY_HEARTHS_SEARCH_MAX).default(""),
});

export type MyHearthsQuery = z.infer<typeof myHearthsQuerySchema>;
export const DEFAULT_MY_HEARTHS_QUERY: MyHearthsQuery = { role: "all", sort: "activity", q: "" };

type RawParams = Record<string, string | string[] | undefined>;

// A repeated param (?role=a&role=b) is read as its first value, like the browser does.
function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Zod-checked role, sort and search from URL search params. */
export function parseMyHearthsQuery(params: RawParams) {
  return myHearthsQuerySchema.safeParse({ role: first(params.role), sort: first(params.sort), q: first(params.q) });
}

/** The page's reading: a bad or stale shared link falls back to All, Last activity, no search. */
export function myHearthsQueryOrDefault(params: RawParams): MyHearthsQuery {
  const r = parseMyHearthsQuery(params);
  return r.success ? r.data : DEFAULT_MY_HEARTHS_QUERY;
}

/** The query string for a view. Defaults are left out so the plain tab URL stays plain. */
export function myHearthsSearch(q: MyHearthsQuery): string {
  const p = new URLSearchParams();
  if (q.role !== "all") p.set("role", q.role);
  if (q.sort !== "activity") p.set("sort", q.sort);
  if (q.q) p.set("q", q.q);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function myHearthsHref(q: MyHearthsQuery): string {
  return `/my-hearths${myHearthsSearch(q)}`;
}

// ---------- rows ----------

export type HearthPill = { label: string; tone: "lit" | "tokenized" | "pending" | "other" };

export type MyHearthView = MyHearth & {
  logo: string | null;
  description: string;
  boosts: number;
  backers: number;
  /** The newest of: the Hearth's newest backing row, its creation, and the person's own contribution. */
  last_activity: string;
  pill: HearthPill;
};

/** The status pill. A Hearth still waiting for review says so before anything else. */
export function hearthPill(h: { status: string; review: string | null }): HearthPill {
  if (h.review === "pending") return { label: "pending", tone: "pending" };
  if (h.status === "spark") return { label: hearthStatusLabel(h.status), tone: "lit" };
  if (h.status === "tokenized") return { label: "tokenized", tone: "tokenized" };
  return { label: hearthStatusLabel(h.status), tone: "other" };
}

export type BackingRow = { hearth_id: string; backer_id: string; kind: string; created_at: string };
export type HearthActivity = { boosts: number; backers: number; last_at: string };

/**
 * Boosts, distinct backers and the newest backing per Hearth, from ONE read of
 * hearth_backers for all the listed Hearths (no query per row). Totals use the same rule
 * as the owner's Backers view (lib/backer-stats.ts).
 */
export function activityByHearth(rows: BackingRow[]): Map<string, HearthActivity> {
  const groups = new Map<string, BackingRow[]>();
  for (const r of rows) {
    const g = groups.get(r.hearth_id);
    if (g) g.push(r);
    else groups.set(r.hearth_id, [r]);
  }
  const out = new Map<string, HearthActivity>();
  for (const [id, g] of groups) {
    const { backers, boosts } = backerStats(g);
    const last_at = g.reduce((m, r) => (r.created_at > m ? r.created_at : m), "");
    out.set(id, { backers, boosts, last_at });
  }
  return out;
}

// bio is read beside the HearthRow columns (api/me/owned.ts HEARTH_COLS).
type HearthSource = HearthRow & { bio?: unknown };

function oneLine(bio: unknown): string {
  return typeof bio === "string" ? bio.replace(/\s+/g, " ").trim() : "";
}

const latest = (...xs: (string | undefined)[]) => xs.reduce<string>((m, x) => (x && x > m ? x : m), "");

/** Adds logo, description, counts, last activity and the pill to each assembled row. */
export function decorateMyHearths(
  rows: MyHearth[],
  hearths: HearthSource[],
  activity: Map<string, HearthActivity>,
): MyHearthView[] {
  const bySlug = new Map(hearths.map((h) => [h.slug, h]));
  return rows.map((r) => {
    const h = bySlug.get(r.slug);
    const a = h ? activity.get(h.id) : undefined;
    return {
      ...r,
      logo: h ? hearthLogo(h) : null,
      description: oneLine(h?.bio),
      boosts: a?.boosts ?? 0,
      backers: a?.backers ?? 0,
      last_activity: latest(a?.last_at, h?.created_at, r.last_at),
      pill: hearthPill(r),
    };
  });
}

// ---------- search, counts, filter, sort ----------

/**
 * Case-insensitive contains-match on name and description. Plain string matching, never a
 * pattern: %, _, *, backslash and regex characters match themselves.
 */
export function matchesSearch(row: Pick<MyHearthView, "name" | "description">, q: string): boolean {
  const needle = q.trim().toLocaleLowerCase("en");
  if (!needle) return true;
  return row.name.toLocaleLowerCase("en").includes(needle) || row.description.toLocaleLowerCase("en").includes(needle);
}

export type MyHearthsCounts = Record<MyHearthsFilter, number>;

/** How many rows each chip would show, after the search and before the role filter. */
export function countMyHearths(rows: Pick<MyHearthView, "roles">[]): MyHearthsCounts {
  const counts: MyHearthsCounts = { all: rows.length, owner: 0, backer: 0, team: 0 };
  for (const r of rows) for (const role of new Set<MyHearthRole>(r.roles)) counts[role] += 1;
  return counts;
}

const byActivity = (a: MyHearthView, b: MyHearthView) =>
  a.last_activity < b.last_activity ? 1 : a.last_activity > b.last_activity ? -1 : 0;
const byName = (a: MyHearthView, b: MyHearthView) =>
  a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.slug.localeCompare(b.slug);

/** The search-matched rows (for the counts) and the rows the current chip and sort show. */
export function viewMyHearths(rows: MyHearthView[], q: MyHearthsQuery): { matched: MyHearthView[]; shown: MyHearthView[] } {
  const matched = rows.filter((r) => matchesSearch(r, q.q));
  const kept = q.role === "all" ? [...matched] : matched.filter((r) => r.roles.includes(q.role as MyHearthRole));
  return { matched, shown: kept.sort(q.sort === "name" ? (a, b) => byName(a, b) || byActivity(a, b) : (a, b) => byActivity(a, b) || byName(a, b)) };
}

const ROLE_LABEL: Record<MyHearthRole, string> = { owner: "yours", backer: "you back it", team: "on the team" };

/** "Yours, you back it": the person's roles on a row, in plain words. */
export function rolesLine(roles: MyHearthRole[]): string {
  const s = roles.map((r) => ROLE_LABEL[r]).join(", ");
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}

export type EmptyState = { text: string; cta: { label: string; href: string } };

/** What an empty view says, and the one place it points to. A search that found nothing says so. */
export function emptyStateFor(q: MyHearthsQuery): EmptyState {
  if (q.q) {
    return { text: `None of your Hearths match "${q.q}".`, cta: { label: "Clear search", href: myHearthsHref({ ...q, q: "" }) } };
  }
  const explore = { label: "Explore Hearths", href: "/explore" };
  switch (q.role) {
    case "all":
      return { text: "No Hearths yet. Boost one you like and it shows up here, or ask for your own.", cta: explore };
    case "owner":
      return { text: "You do not own a Hearth yet. Ask for one and it shows up here.", cta: { label: "New Hearth", href: "/start" } };
    case "backer":
      return { text: "You do not back a Hearth yet. Boost one you like and it shows up here.", cta: explore };
    case "team":
      return { text: "You are not on a Hearth team yet. A team sign-up made with your wallet shows up here.", cta: explore };
  }
}

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** "Nov 29, 2026", or "" for a missing or unreadable date. UTC so server and phone agree. */
export function formatActivityDate(iso: string): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : DATE.format(t);
}
