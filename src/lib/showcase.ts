// The five projects the Home page puts first, in this order (Zaal, 24 Dec 2026, ORD-2564;
// replaces the 14 Nov list). `line` replaces the Hearth's own bio where that bio does not
// read well on the front page. `with` is a second Hearth shown beside the first. Pure, so
// it is unit-tested.
export interface TopEntry {
  slug: string;
  with?: string;
  line?: string;
}

export const TOP_FIVE: readonly TopEntry[] = [
  { slug: "wavewarz" },
  { slug: "zao-fractal" },
  { slug: "zabal", with: "zabal-gamez", line: "The ZAO's culture community, with ZABAL GAMEZ." },
  { slug: "zao-newsletter" },
  { slug: "sparkz", line: "Sparkz itself, built in the open as its own Hearth." },
];

export interface TopProject<T> {
  hearth: T;
  companion: T | null;
  picture: string;
  story: string;
}

export interface TopCard<T> {
  hearth: T;
  companion: T | null;
  picture: string | null;
  story: string;
}

// The list view: a project gets a row only when its Hearth is public and has both a picture
// and a story, so the page never shows an empty row. A public Hearth with a story and no
// picture is returned in `plain`, to be named in one line of text. A missing Hearth is
// skipped. The cards view uses `cards`: the same Hearths as `projects` and `plain` together,
// in the top-five order, where one without a picture shows its name instead.
export function pickTopFive<T extends { slug: string; bio?: string | null }>(
  hearths: T[],
  pictureOf: (h: T) => string | null,
  entries: readonly TopEntry[] = TOP_FIVE,
): { projects: TopProject<T>[]; plain: T[]; cards: TopCard<T>[] } {
  const bySlug = new Map(hearths.map((h) => [h.slug, h]));
  const projects: TopProject<T>[] = [];
  const plain: T[] = [];
  const cards: TopCard<T>[] = [];
  for (const e of entries) {
    const hearth = bySlug.get(e.slug);
    const story = hearth?.bio?.trim() ? (e.line ?? hearth.bio.trim()) : null;
    if (!hearth || !story) continue;
    const picture = pictureOf(hearth);
    const companion = (e.with && bySlug.get(e.with)) || null;
    cards.push({ hearth, companion, picture, story });
    if (!picture) {
      plain.push(hearth);
      continue;
    }
    projects.push({ hearth, companion, picture, story });
  }
  return { projects, plain, cards };
}

// The one line shown when there is no project to list. A failed read and a list that is
// really empty are different things, and the visitor is told which.
export function emptyProjectsLine(unavailable: boolean): string {
  return unavailable ? "Projects could not load. Try again in a moment." : "Hearths are spinning up. Check back soon.";
}
