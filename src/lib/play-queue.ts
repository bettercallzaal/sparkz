// What plays after a song ends. The music never stops by itself (IMan, 19 Dec 2026: "when he
// hits play it should continue playing till the user hits stop"): a run goes through every
// song once, then a new run starts. In order, it goes on from the current song and comes
// round to the ones before it. On shuffle, it picks any song not yet played in this run.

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

/** One song from each artist in turn, so the music moves between Hearths. */
export function mixArtists<S>(artists: readonly (readonly S[])[]): S[] {
  const longest = Math.max(0, ...artists.map((a) => a.length));
  return Array.from({ length: longest }, (_, i) => artists.flatMap((a) => (i < a.length ? [a[i]] : []))).flat();
}

/** The next song not yet played in this run, or null when the run is over. */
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

/**
 * Plays reported to SONGCHAINN in a row with nobody touching the player. Past this the music
 * carries on, but the plays are not counted: a tab left open must not run up an artist's
 * streams forever. Any tap on the player starts the count again.
 */
export const REPORT_LIMIT = 40;

/**
 * What plays when a song ends (manual = false) or Next is tapped (manual = true). Repeating one
 * song replays it when it ends, but Next still moves on. Null only when nothing can be played.
 */
export function upNext<S extends Playable>(
  queue: readonly S[],
  currentId: string,
  played: ReadonlySet<string>,
  opts: { shuffle: boolean; repeatOne: boolean; manual: boolean },
  random: () => number = Math.random,
): { song: S; newRun: boolean } | null {
  const same = queue.find((s) => s.id === currentId);
  if (opts.repeatOne && !opts.manual && same) return { song: same, newRun: false };
  const n = nextSong(queue, currentId, played, opts.shuffle, random);
  if (n) return { song: n, newRun: false };
  const again = nextSong(queue, currentId, new Set(), opts.shuffle, random) ?? same;
  return again ? { song: again, newRun: true } : null;
}

/** Previous: the song heard before the current one, or null at the start. */
export function previousSong<S extends Playable>(history: readonly S[]): S | null {
  return history.length >= 2 ? history[history.length - 2] : null;
}

/** Past this many seconds into a song, Previous goes back to its start instead. */
export const RESTART_AFTER_SECONDS = 3;

/** Wait before moving past a song that will not load: 1s, 2s, 4s, up to 30s while offline. */
export function retryDelayMs(missesInARow: number): number {
  return Math.min(30_000, 1000 * 2 ** Math.min(missesInARow, 10));
}
