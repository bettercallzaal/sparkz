// How the My Sparkz tab filters, counts, sorts and labels its rows. Pure and free of
// viem, so the page (a client component) imports it; lib/my-sparkz.ts builds the rows.
// Zaal, 29 Nov 2026 ("This looks terrible, add way more info and filtering"): chips by
// kind with counts, a sort, one row per boosted Hearth, bounty status and claims, and one
// next action per row. The filter lives in the URL (?kind=&sort=) so a view can be shared.

import { z } from "zod";
import type { MySpark, MySparkKind } from "@/lib/my-sparkz";
import { CLAIMS_CAP } from "@/lib/poidh/abi";

export const MY_SPARKZ_FILTERS = [
  { value: "all", label: "All" },
  { value: "bounty", label: "Bounties" },
  { value: "boost", label: "Boosts" },
  { value: "event", label: "Events" },
  { value: "token", label: "Collectibles" },
  { value: "nft", label: "Collectibles" },
  { value: "moment", label: "Moments" },
] as const;

export type MySparkzFilter = (typeof MY_SPARKZ_FILTERS)[number]["value"];

export const MY_SPARKZ_SORTS = [
  { value: "newest", label: "Newest" },
  { value: "hearth", label: "By Hearth" },
] as const;

export type MySparkzSort = (typeof MY_SPARKZ_SORTS)[number]["value"];

const FILTER_VALUES = MY_SPARKZ_FILTERS.map((f) => f.value) as [MySparkzFilter, ...MySparkzFilter[]];
const SORT_VALUES = MY_SPARKZ_SORTS.map((s) => s.value) as [MySparkzSort, ...MySparkzSort[]];

export const mySparkzQuerySchema = z.object({
  kind: z.enum(FILTER_VALUES).default("all"),
  sort: z.enum(SORT_VALUES).default("newest"),
});

export type MySparkzQuery = z.infer<typeof mySparkzQuerySchema>;
export const DEFAULT_MY_SPARKZ_QUERY: MySparkzQuery = { kind: "all", sort: "newest" };

type RawParams = Record<string, string | string[] | undefined>;

// A repeated param (?kind=a&kind=b) is read as its first value, like the browser does.
function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Zod-checked filter and sort from URL search params. */
export function parseMySparkzQuery(params: RawParams) {
  return mySparkzQuerySchema.safeParse({ kind: first(params.kind), sort: first(params.sort) });
}

/** The page's reading: a bad or stale shared link falls back to All, Newest instead of an error. */
export function mySparkzQueryOrDefault(params: RawParams): MySparkzQuery {
  const r = parseMySparkzQuery(params);
  return r.success ? r.data : DEFAULT_MY_SPARKZ_QUERY;
}

/** The URL for a chip or sort link. Defaults are left out so the plain tab URL stays plain. */
export function mySparkzHref(q: MySparkzQuery): string {
  const p = new URLSearchParams();
  if (q.kind !== "all") p.set("kind", q.kind);
  if (q.sort !== "newest") p.set("sort", q.sort);
  const s = p.toString();
  return s ? `/my-sparkz?${s}` : "/my-sparkz";
}

export type MySparkzCounts = Record<MySparkzFilter, number>;

/** How many rows each chip would show. Counted before filtering, so every chip has its number. */
export function countMySparkz(rows: MySpark[]): MySparkzCounts {
  const counts: MySparkzCounts = { all: rows.length, bounty: 0, boost: 0, event: 0, token: 0, nft: 0, moment: 0 };
  for (const r of rows) counts[r.kind] += 1;
  return counts;
}

const newest = (a: MySpark, b: MySpark) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);

/** The rows one chip and sort show. "hearth" is A to Z by Hearth name, newest first inside each. */
export function filterAndSortMySparkz(rows: MySpark[], q: MySparkzQuery): MySpark[] {
  const kept = q.kind === "all" ? [...rows] : rows.filter((r) => r.kind === q.kind);
  if (q.sort === "hearth") {
    return kept.sort((a, b) => a.hearth.name.localeCompare(b.hearth.name, "en") || a.hearth.slug.localeCompare(b.hearth.slug) || newest(a, b));
  }
  return kept.sort(newest);
}

export const KIND_LABEL: Record<MySparkKind, string> = {
  moment: "Moment",
  token: "Collectible",
  nft: "Collectible",
  bounty: "Bounty",
  event: "Event",
  boost: "Boost",
};

export type EmptyState = { text: string; cta: { label: string; href: string } };

/** What an empty chip says, and the one place it points to. */
export function emptyStateFor(kind: MySparkzFilter): EmptyState {
  const explore = { label: "Find a Hearth", href: "/explore" };
  switch (kind) {
    case "all":
      return { text: "No Sparks yet. A Spark lives on a Hearth: a bounty you post, an event, or a boost you give.", cta: explore };
    case "bounty":
      return { text: "No bounties yet. Open one from the Bounties tab of a Hearth you own.", cta: { label: "Your Hearths", href: "/my-hearths" } };
    case "boost":
      return { text: "No boosts yet. Boost a Hearth you like and it shows up here.", cta: explore };
    case "event":
      return { text: "No events yet. Add one from a Hearth you own.", cta: { label: "Your Hearths", href: "/my-hearths" } };
    case "token":
      return { text: "No collectibles yet.", cta: { label: "Your Hearths", href: "/my-hearths" } };
    case "nft":
      return { text: "No collectibles yet.", cta: explore };
    case "moment":
      return { text: "No moments yet.", cta: explore };
  }
}

export type RowAction =
  | { type: "link"; label: string; href: string; external: boolean }
  | { type: "share"; label: string; path: string; text: string };

/**
 * The one next thing to do with a row. A bounty points at poidh (claims and votes happen
 * there, with the visitor's own wallet); a live or planned Spark is worth sharing; the rest
 * open the Hearth.
 */
export function nextAction(r: MySpark): RowAction {
  if (r.kind === "bounty" && r.bounty) {
    const label = r.bounty.claims && r.bounty.claims > 0 ? "See claims" : "View on poidh";
    return { type: "link", label, href: r.bounty.url, external: true };
  }
  if ((r.kind === "event" || r.kind === "moment" || r.kind === "nft") && (r.status === "live" || r.status === "planned")) {
    return { type: "share", label: "Share", path: r.hearth.href, text: `${r.title} on ${r.hearth.name}` };
  }
  return { type: "link", label: "View", href: r.hearth.href, external: false };
}

const STATUS_LABEL = { planned: "Planned", live: "Live", ended: "Ended", cancelled: "Cancelled" } as const;

/** The detail line under a row's title: what state it is in, in plain words. */
export function rowDetail(r: MySpark): string {
  if (r.kind === "bounty" && r.bounty) {
    // Short enough for one line at iPhone width; the title already names the bounty.
    if (r.bounty.state === "unknown") return "Status not readable right now";
    const state = r.bounty.state === "open" ? "Open" : "Closed";
    const n = r.bounty.claims ?? 0;
    // Every claim is read, up to CLAIMS_CAP (lib/poidh/client.ts).
    const claims = n >= CLAIMS_CAP ? `${CLAIMS_CAP}+ claims` : `${n} claim${n === 1 ? "" : "s"}`;
    return `${state}, ${claims}`;
  }
  if (r.kind === "boost") {
    const n = r.boosts ?? 1;
    return n === 1 ? "Boosted once" : `Boosted ${n} times`;
  }
  if (r.kind === "token") return "Collectible";
  return r.status ? STATUS_LABEL[r.status] : "";
}

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** "Nov 29, 2026", or "" for a missing or unreadable date. UTC so server and phone agree. */
export function formatSparkDate(iso: string): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : DATE.format(t);
}
