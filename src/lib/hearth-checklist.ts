import type { Hearth } from "@/lib/supabase/types";
import { BOOSTR_HEARTHS, RESPECT_LEADERBOARD_HEARTH_SLUG } from "@/lib/boostr";
import { hearthHatConfig } from "@/lib/hats";
import { hatClaimUrl } from "@/lib/hat-claim";
import { songchainnLink } from "@/lib/songchainn-site";

// The Hearth checklist (ORD-2493, Zaal 18 Dec): every public Hearth and what it has, so the
// gaps are plain. Each check comes from the Hearth's own record and carries the link that
// proves it. An item with nothing behind it stays blank: never a guess.

import { CHECK_ITEMS, CHECK_LABELS, type CheckItem, type ChecklistRow } from "@/lib/hearth-checklist-shared";

export { CHECK_ITEMS, CHECK_LABELS, filterChecklist, type CheckItem, type ChecklistRow, type CheckFilter } from "@/lib/hearth-checklist-shared";

function httpsUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function githubUrl(v: unknown): string | null {
  const u = httpsUrl(v);
  return u && new URL(u).hostname === "github.com" ? u : null;
}

function nonEmpty(v: unknown): boolean {
  return (typeof v === "string" && v.trim() !== "") || (typeof v === "number" && Number.isFinite(v));
}

export function checklistRow(h: Pick<Hearth, "slug" | "name" | "economic_config" | "metadata">): ChecklistRow {
  const econ = (h.economic_config ?? {}) as Record<string, unknown>;
  const meta = (h.metadata ?? {}) as Record<string, unknown>;
  const links = (meta.links ?? {}) as Record<string, unknown>;
  const page = `/c/${h.slug}`;
  const checks: Partial<Record<CheckItem, string>> = {};

  const website = httpsUrl(links.website);
  if (website) checks.website = songchainnLink(website);
  const github = githubUrl(links.github) ?? githubUrl(meta.repo_url);
  if (github) checks.github = github;

  const empireId = nonEmpty(econ.empire_id) ? String(econ.empire_id).trim() : null;
  const hasEmpire = Boolean(empireId || nonEmpty(econ.empire_address));
  if (hasEmpire) checks.empire = empireId ? `https://www.empirebuilder.world/empire/${encodeURIComponent(empireId)}` : page;
  // The Empire's vault is the Hearth's treasury (hearth-integrations: "Treasury, Empire Builder").
  if (nonEmpty(econ.empire_address)) checks.treasury = checks.empire ?? page;
  const hasToken = nonEmpty(econ.token_address);
  if (hasToken) checks.token = page;

  // The Hearth page shows a leaderboard for an Empire (econ.empire_id, /c/[slug]/page.tsx), for the
  // BOOSTR Hearths and for the Respect Hearth. The check follows all three.
  if (empireId || BOOSTR_HEARTHS.has(h.slug) || h.slug === RESPECT_LEADERBOARD_HEARTH_SLUG) checks.leaderboard = page;
  // /c/<slug>/hat only answers for Hearths with a claim link (hat-claim.ts); every other
  // slug gets a 404 there. A hat set in metadata shows on the Hearth page itself.
  if (hatClaimUrl(h.slug)) checks.hat = `${page}/hat`;
  else if (hearthHatConfig(meta)) checks.hat = page;

  const tokenless = hasEmpire && !hasToken;
  const idea = !hasEmpire;
  const have = CHECK_ITEMS.filter((k) => checks[k]).map((k) => CHECK_LABELS[k]);
  const lead = idea ? "Idea, no Empire yet." : tokenless ? "Tokenless Empire." : "Empire with a token.";
  const note = have.length ? `${lead} Has ${have.join(", ")}.` : `${lead} Nothing linked yet.`;

  return { slug: h.slug, name: h.name, checks, tokenless, idea, note };
}

// Reads every page of a list (Supabase returns at most 1000 rows a call). It stops when the
// reported total is reached or a page comes back short, and never past maxRows. complete is
// false when fewer rows were read than the total, so the page can say so instead of cutting silently.
export async function readAllPages<T>(
  fetchPage: (from: number, to: number) => Promise<{ rows: T[]; total: number | null }>,
  pageSize = 1000,
  maxRows = 10000,
): Promise<{ rows: T[]; total: number | null; complete: boolean }> {
  const rows: T[] = [];
  let total: number | null = null;
  while (rows.length < maxRows) {
    const page = await fetchPage(rows.length, Math.min(rows.length + pageSize, maxRows) - 1);
    if (page.total != null) total = page.total;
    rows.push(...page.rows);
    if (page.rows.length < pageSize || (total != null && rows.length >= total)) break;
  }
  const complete = total == null ? rows.length < maxRows : rows.length >= total;
  return { rows, total, complete };
}

export function buildChecklist(
  hearths: Pick<Hearth, "slug" | "name" | "economic_config" | "metadata">[],
): ChecklistRow[] {
  return hearths.map(checklistRow).sort((a, b) => a.name.localeCompare(b.name));
}
