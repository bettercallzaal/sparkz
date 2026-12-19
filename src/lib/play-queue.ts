// What plays after a song ends. A run goes through every song in the list once and then
// stops, so a tab left open does not report plays to SONGCHAINN forever. In order, it goes
// on from the current song and comes round to the ones before it. On shuffle, it picks any
// song not yet played in this run.

export interface Playable {
  id: string;
  audioUrl?: string | null;
}

/** The list the song was tapped in first, then every other song, each once, playable only. */
export function buildQueue<S extends Playable>(tapped: readonly S[], rest: readonly S[] = []): S[] {
  const seen = new Set<string>();
  return [...tapped, ...rest].filter((s) => {
    if (!s.audioUrl || seen.has(s.id)) return false;
    seen.add(s.id);
    return true;
  });
}

export function nextSong<S extends Playable>(
  queue: readonly S[],
  currentId: string,
  played: ReadonlySet<string>,
  shuffle: boolean,
  random: () => number = Math.random,
): S | null {
  const at = queue.findIndex((s) => s.id === currentId);
  const after = [...queue.slice(at + 1), ...queue.slice(0, Math.max(at, 0))];
  const left = after.filter((s) => s.id !== currentId && !played.has(s.id));
  if (left.length === 0) return null;
  return left[shuffle ? Math.floor(random() * left.length) : 0];
}
