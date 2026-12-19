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

/** Repeat: off (a run plays each song once), all (the run starts over), one (the same song again). */
export type Repeat = "off" | "all" | "one";

export const REPEATS: readonly Repeat[] = ["off", "all", "one"];

/** The repeat setting after one tap on the Repeat button: off, then all, then one, then off. */
export function nextRepeat(r: Repeat): Repeat {
  return REPEATS[(REPEATS.indexOf(r) + 1) % REPEATS.length];
}

/**
 * Songs that may start one after another with nobody tapping. Repeat could otherwise loop a
 * tab left open forever and keep reporting plays to SONGCHAINN; past this the music stops.
 */
export const AUTO_LIMIT = 40;

/**
 * What plays when a song ends (manual = false) or Next is tapped (manual = true), with repeat.
 * Repeat one replays the song when it ends, but Next still moves on. Repeat all starts a new
 * run once every song has played. Returns the song and whether a new run began.
 */
export function upNext<S extends Playable>(
  queue: readonly S[],
  currentId: string,
  played: ReadonlySet<string>,
  opts: { shuffle: boolean; repeat: Repeat; manual: boolean },
  random: () => number = Math.random,
): { song: S; newRun: boolean } | null {
  if (opts.repeat === "one" && !opts.manual) {
    const same = queue.find((s) => s.id === currentId);
    return same ? { song: same, newRun: false } : null;
  }
  const n = nextSong(queue, currentId, played, opts.shuffle, random);
  if (n) return { song: n, newRun: false };
  if (opts.repeat === "off") return null;
  const again = nextSong(queue, currentId, new Set([currentId]), opts.shuffle, random);
  if (again) return { song: again, newRun: true };
  // A list of one song: repeat all plays it again.
  const only = queue.find((s) => s.id === currentId);
  return only ? { song: only, newRun: true } : null;
}

/** Previous: the song heard before the current one in this run, or null at the start. */
export function previousSong<S extends Playable>(history: readonly S[]): S | null {
  return history.length >= 2 ? history[history.length - 2] : null;
}

/** Past this many seconds into a song, Previous goes back to its start instead. */
export const RESTART_AFTER_SECONDS = 3;
