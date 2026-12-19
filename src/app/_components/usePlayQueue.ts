"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { AUTO_LIMIT, buildQueue, previousSong, RESTART_AFTER_SECONDS, upNext, type Repeat } from "@/lib/play-queue";
import type { SongRow } from "./SongchainnSongs";
import { useSongAudio } from "./useSongAudio";

// Keeps the music going: when a song ends the next one starts on the same audio element,
// which is what lets a phone play it without another tap (see play-queue.ts for the order).
// Previous, Next, Shuffle and Repeat sit on top. Shuffle and Repeat are kept per browser.

const PREFS_KEY = "sparkz:player";
type Prefs = { shuffle: boolean; repeat: Repeat };
const DEFAULT_PREFS: Prefs = { shuffle: false, repeat: "off" };

// Shuffle and Repeat, kept per browser. A tiny store so every player on the page agrees, and
// the server render (no localStorage) uses the defaults without a hydration mismatch.
let prefsCache: Prefs | null = null;
const listeners = new Set<() => void>();

function readPrefs(): Prefs {
  if (prefsCache) return prefsCache;
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
    const repeat: Repeat = p.repeat === "all" || p.repeat === "one" ? p.repeat : "off";
    prefsCache = { shuffle: p.shuffle === true, repeat };
  } catch {
    prefsCache = DEFAULT_PREFS;
  }
  return prefsCache;
}

function writePrefs(next: Prefs) {
  prefsCache = next;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Private window or blocked storage: the setting still works until the page closes.
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function usePlayQueue(onAdvance?: (s: SongRow) => void) {
  const queue = useRef<SongRow[]>([]);
  const played = useRef(new Set<string>());
  // The songs heard in this run, in order, for Previous.
  const history = useRef<SongRow[]>([]);
  // True while the current song was started by the queue, not by a tap.
  const auto = useRef(false);
  // Songs started in a row with nobody tapping (AUTO_LIMIT).
  const autoCount = useRef(0);
  const [hasNext, setHasNext] = useState(false);
  const { shuffle, repeat } = useSyncExternalStore(subscribe, readPrefs, () => DEFAULT_PREFS);
  const setShuffle = (on: boolean) => writePrefs({ shuffle: on, repeat });
  const setRepeat = (r: Repeat) => {
    writePrefs({ shuffle, repeat: r });
    refresh(r);
  };

  const unplayed = () => queue.current.some((s) => !played.current.has(s.id));
  const refresh = (r: Repeat = repeat) => {
    setHasNext(unplayed() || (r === "all" && queue.current.length > 0));
  };

  /** Takes the song after `fromId` and marks it played. */
  const take = (fromId: string, manual: boolean) => {
    if (manual) autoCount.current = 0;
    else if (++autoCount.current > AUTO_LIMIT) return null;
    const n = upNext(queue.current, fromId, played.current, { shuffle, repeat, manual });
    const s = n?.song;
    const src = s?.audioUrl;
    if (!n || !s || !src) return null;
    if (n.newRun) played.current = new Set();
    auto.current = !manual;
    played.current.add(s.id);
    if (s.id !== fromId) history.current.push(s);
    refresh();
    onAdvance?.(s);
    return { id: s.id, src };
  };

  const player = useSongAudio((id, failed) => {
    // A song the person tapped that will not load stays put and says so.
    if (failed && !auto.current) return null;
    // A song that will not load is never repeated on its own.
    if (failed && repeat === "one") return null;
    return take(id, false);
  });

  /** A tap on a song: play or pause it, and line up what follows. */
  const tap = (s: SongRow, list: SongRow[], rest: SongRow[] = []) => {
    if (!s.audioUrl) return;
    autoCount.current = 0;
    // A new song, or a replay of the one a finished run stopped on, lines up a fresh run.
    const over = player.paused && player.duration > 0 && player.time >= player.duration - 0.5;
    if (player.id !== s.id || over) {
      queue.current = buildQueue(list, rest);
      played.current = new Set([s.id]);
      history.current = [s];
      auto.current = false;
      refresh();
    }
    player.toggle(s.id, s.audioUrl);
  };

  const next = () => {
    const n = player.id ? take(player.id, true) : null;
    if (n) player.toggle(n.id, n.src);
  };

  /** Back to the start of this song, or (near its start) the song heard before it. */
  const previous = () => {
    if (!player.id) return;
    autoCount.current = 0;
    const prev = previousSong(history.current);
    const prevSrc = prev?.audioUrl;
    if (player.time > RESTART_AFTER_SECONDS || !prev || !prevSrc) {
      player.seek(0);
      if (player.paused) player.toggle(player.id, "");
      return;
    }
    history.current.pop();
    auto.current = false;
    refresh();
    onAdvance?.(prev);
    player.toggle(prev.id, prevSrc);
  };

  const on = player.id !== null;
  return {
    player,
    tap,
    next,
    previous,
    hasNext: hasNext && on,
    hasPrev: on,
    shuffle,
    setShuffle,
    repeat,
    setRepeat,
  };
}
