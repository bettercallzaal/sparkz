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

// A project gets a card only when its Hearth is public and has both a picture and a story,
// so the page never shows an empty card. A public Hearth with a story and no picture is
// returned in `plain`, to be named in one line of text. A missing Hearth is skipped.
export function pickTopFive<T extends { slug: string; bio?: string | null }>(
  hearths: T[],
  pictureOf: (h: T) => string | null,
  entries: readonly TopEntry[] = TOP_FIVE,
): { projects: TopProject<T>[]; plain: T[] } {
  const bySlug = new Map(hearths.map((h) => [h.slug, h]));
  const projects: TopProject<T>[] = [];
  const plain: T[] = [];
  for (const e of entries) {
    const hearth = bySlug.get(e.slug);
    const story = hearth?.bio?.trim() ? (e.line ?? hearth.bio.trim()) : null;
    if (!hearth || !story) continue;
    const picture = pictureOf(hearth);
    if (!picture) {
      plain.push(hearth);
      continue;
    }
    projects.push({ hearth, companion: (e.with && bySlug.get(e.with)) || null, picture, story });
  }
  return { projects, plain };
}
