// The songs a person listened to on Sparkz (Zaal, 1 Jan 2027: "I wanna turn on logging all
// my songs listened to"). Off until they turn it on. Kept in this browser only, one log per
// account id like the Backed lists, because a browser can be shared: nobody sees another
// account's log, and Sparkz's server never gets it. A song goes in once it has been heard for
// as long as a counted play (PLAY_COUNTS_AFTER_SECONDS).

const KEY = "sparkz:song-log";
/** The newest songs kept. Past this the oldest go, so the browser never fills up. */
export const LOG_LIMIT = 2000;

export interface HeardSong {
  id: string;
  title: string;
  artist: string;
  href: string;
  /** When it was heard, in milliseconds. */
  at: number;
}
export interface SongLog {
  on: boolean;
  /** Newest first. */
  songs: HeardSong[];
}
export const EMPTY_LOG: SongLog = { on: false, songs: [] };
type Store = Pick<Storage, "getItem" | "setItem" | "length" | "key">;

const NO_STORE: Store = {
  length: 0,
  key: () => null,
  getItem: () => null,
  setItem: () => {
    throw new Error("storage is blocked");
  },
};
/** The browser's storage. Only asking for it throws where it is blocked, so that is caught here. */
export function browserStore(): Store {
  try {
    return window.localStorage ?? NO_STORE;
  } catch {
    return NO_STORE;
  }
}

const isSong = (x: unknown): x is HeardSong => {
  const s = x as HeardSong | null;
  return !!s && typeof s.id === "string" && typeof s.title === "string" && typeof s.artist === "string" &&
    typeof s.href === "string" && /^\/(?!\/)/.test(s.href) && Number.isFinite(s.at);
};

/** Anything unreadable counts as an empty log that is off. */
export function parseLog(raw: string | null): SongLog {
  if (!raw) return EMPTY_LOG;
  try {
    const v = JSON.parse(raw) as { on?: unknown; songs?: unknown };
    return { on: v?.on === true, songs: Array.isArray(v?.songs) ? v.songs.filter(isSong).slice(0, LOG_LIMIT) : [] };
  } catch {
    return EMPTY_LOG;
  }
}

const listeners = new Set<() => void>();
const keyOf = (who: string) => `${KEY}:${who}`;

/** The saved text, which is also what tells React that something changed. */
export function rawLog(store: Store, who: string): string | null {
  try {
    return store.getItem(keyOf(who));
  } catch {
    return null;
  }
}

/** False when the browser would not save it. */
export function saveLog(store: Store, who: string, log: SongLog): boolean {
  try {
    store.setItem(keyOf(who), JSON.stringify(log));
  } catch {
    return false;
  }
  listeners.forEach((l) => l());
  return true;
}

/** Is any log in this browser on? Asked first, so nobody else costs a session read. */
export function anyLogOn(store: Store): boolean {
  try {
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k?.startsWith(`${KEY}:`) && parseLog(store.getItem(k)).on) return true;
    }
  } catch {
    // Blocked storage: there is no log.
  }
  return false;
}

/** Adds the song when this person's log is on. */
export function logSong(store: Store, who: string, song: HeardSong): void {
  const log = parseLog(rawLog(store, who));
  if (log.on) saveLog(store, who, { on: true, songs: [song, ...log.songs].slice(0, LOG_LIMIT) });
}

/** This tab's own changes, and the ones made in other tabs. */
export function onLogChange(l: () => void): () => void {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", l);
  };
}
