// Search on Listen (/explore?music=1). It covers every song the page shows: today's top 10
// and each artist's row. A song in both shows once, and an artist row also matches by the
// artist's name. `term` is already trimmed and lower-cased; an empty term finds nothing.
export interface SearchableSong {
  id: string;
  title: string;
  artist: string;
}

export function searchListen<S extends SearchableSong>(
  term: string,
  top: readonly S[],
  artists: readonly { name: string; songs: readonly S[] }[],
): S[] {
  if (!term) return [];
  const seen = new Set<string>();
  const found: S[] = [];
  const consider = (s: S, also = "") => {
    if (seen.has(s.id) || !`${s.title} ${s.artist} ${also}`.toLowerCase().includes(term)) return;
    seen.add(s.id);
    found.push(s);
  };
  for (const s of top) consider(s);
  for (const a of artists) for (const s of a.songs) consider(s, a.name);
  return found;
}
