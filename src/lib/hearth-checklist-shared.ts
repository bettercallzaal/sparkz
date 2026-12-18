// The checklist types and filter, with no server imports, so the client page can use them
// (ORD-2493). hearth-checklist.ts builds the rows on the server.

export const CHECK_ITEMS = ["website", "github", "empire", "token", "treasury", "leaderboard", "hat"] as const;
export type CheckItem = (typeof CHECK_ITEMS)[number];

export const CHECK_LABELS: Record<CheckItem, string> = {
  website: "Website",
  github: "GitHub",
  empire: "Empire",
  token: "Token",
  treasury: "Treasury",
  leaderboard: "Leaderboard",
  hat: "Hat",
};

export interface ChecklistRow {
  slug: string;
  name: string;
  /** Proof link per item that is there; a missing key means a blank. */
  checks: Partial<Record<CheckItem, string>>;
  /** An Empire with no token. */
  tokenless: boolean;
  /** No Empire yet: still an idea, which is allowed. */
  idea: boolean;
  note: string;
}

/** "has" keeps rows with the item, "missing" keeps rows without it; items not in the map are ignored. */
export type CheckFilter = Partial<Record<CheckItem, "has" | "missing">>;

export function filterChecklist(rows: ChecklistRow[], filter: CheckFilter): ChecklistRow[] {
  const active = CHECK_ITEMS.filter((k) => filter[k]);
  return rows.filter((r) => active.every((k) => (filter[k] === "has") === Boolean(r.checks[k])));
}
