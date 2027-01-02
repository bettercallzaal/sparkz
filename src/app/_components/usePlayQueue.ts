"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { buildQueue, previousSong, REPORT_LIMIT, RESTART_AFTER_SECONDS, upNext } from "@/lib/play-queue";
import { playCounted } from "@/lib/heard-plays";
import { anyLogOn, browserStore, logSong } from "@/lib/song-log";
import { currentBackerIds } from "@/lib/auth-session-client";
import { songPageOf } from "@/lib/playlists";
import { SONGCHAINN_HEARTH } from "@/lib/songchainn-site";
import type { SongRow } from "./SongchainnSongs";
import { useSongAudio } from "./useSongAudio";

// Keeps the music going until somebody stops it (IMan, 19 Dec 2026), like the room on
// SONGCHAINN. When a song ends the next one starts on the same audio element, which is what
// lets a phone play it without another tap. First the rest of the list it was tapped in, then
// the songs of every artist with an open Hearth (/api/listen), then round again (play-queue.ts
// has the order). Previous, Next, Shuffle and Repeat sit on top, the last two kept per browser.

const PREFS_KEY = "sparkz:player";
type Prefs = { shuffle: boolean; repeatOne: boolean };
const DEFAULT_PREFS: Prefs = { shuffle: false, repeatOne: false };

// A tiny store, so the server render (no localStorage) uses the defaults without a hydration
// mismatch.
let prefsCache: Prefs | null = null;
const listeners = new Set<() => void>();

function readPrefs(): Prefs {
  if (prefsCache) return prefsCache;
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
    prefsCache = { shuffle: p.shuffle === true, repeatOne: p.repeat === "one" };
  } catch {
    prefsCache = DEFAULT_PREFS;
  }
  return prefsCache;
}

function writePrefs(next: Prefs) {
  prefsCache = next;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ shuffle: next.shuffle, repeat: next.repeatOne ? "one" : "off" }));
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

async function fetchHearthSongs(): Promise<SongRow[] | null> {
  try {
    const res = await fetch("/api/listen");
    const json = (await res.json()) as { ok?: boolean; data?: SongRow[] };
    return res.ok && json.ok && Array.isArray(json.data) ? json.data : null;
  } catch {
    return null;
  }
}

export function usePlayQueue() {
  // The list the song was tapped in, and every Hearth song after it.
  const tapped = useRef<SongRow[]>([]);
  const everyHearth = useRef<SongRow[]>([]);
  // True on a playlist: only its own songs play, round and round, never the rest of Sparkz.
  const only = useRef(false);
  const queue = useRef<SongRow[]>([]);
  const played = useRef(new Set<string>());
  // The songs heard, in order, for Previous.
  const history = useRef<SongRow[]>([]);
  // True while the current song was started by the queue, not by a tap.
  const auto = useRef(false);
  // Songs started in a row with nobody touching the player (REPORT_LIMIT).
  const autoCount = useRef(0);
  // The shuffle draw for the next song, made early so the player can download it ahead.
  const roll = useRef(0.5);
  const [song, setSong] = useState<SongRow | null>(null);
  const { shuffle, repeatOne } = useSyncExternalStore(subscribe, readPrefs, () => DEFAULT_PREFS);

  const line = () => {
    queue.current = buildQueue(tapped.current, only.current ? [] : everyHearth.current);
  };
  // Read on the first tap and again at each new run, so a stream left on for hours picks up
  // new songs. A failed read keeps the songs it already has.
  const refreshHearthSongs = () => {
    void fetchHearthSongs().then((songs) => {
      if (!songs) return;
      everyHearth.current = songs;
      line();
    });
  };

  /** Takes the song after `fromId` and marks it played. `manual`: Next, not the song ending. */
  const take = (fromId: string, manual: boolean, failed = false) => {
    autoCount.current = manual ? 0 : autoCount.current + 1;
    // A song that will not load is never the one repeated.
    const n = upNext(queue.current, fromId, played.current, { shuffle, repeatOne, manual: manual || failed }, () => roll.current);
    const s = n?.song;
    const src = s?.audioUrl;
    if (!n || !s || !src) return null;
    roll.current = Math.random();
    if (n.newRun) {
      played.current = new Set();
      // A song with no open Hearth plays when it is tapped, and is not brought round again.
      tapped.current = tapped.current.filter((x) => x.hearthHref !== null);
      line();
      refreshHearthSongs();
    }
    auto.current = !manual;
    played.current.add(s.id);
    if (s.id !== fromId) history.current = [...history.current, s].slice(-100);
    setSong(s);
    return { id: s.id, src };
  };

  const player = useSongAudio(
    // A song the person just tapped that will not load stays put and says so.
    (id, failed, heard) => (failed && !heard && !auto.current ? null : take(id, false, failed)),
    () => autoCount.current < REPORT_LIMIT,
    // The song may have changed by the time SONGCHAINN answers, so it is found by its id.
    (id) => {
      const s = history.current.find((x) => x.id === id);
      if (s) playCounted(id, s.plays);
    },
    // What take() will pick when this song ends, so it can be downloaded ahead.
    (id) => {
      const s = upNext(queue.current, id, played.current, { shuffle, repeatOne, manual: false }, () => roll.current)?.song;
      return s?.audioUrl ? { id: s.id, src: s.audioUrl } : null;
    },
    // The listener's own log, when they switched it on (Me page).
    (id) => {
      const s = history.current.find((x) => x.id === id);
      const store = browserStore();
      if (!s || !anyLogOn(store)) return;
      const at = Date.now();
      void currentBackerIds().then((ids) => {
        if (ids?.[0]) logSong(store, ids[0], { id: s.id, title: s.title, artist: s.artist, href: songPageOf(s) ?? s.hearthHref ?? SONGCHAINN_HEARTH, at });
      });
    },
  );

  /** A tap on a song: play or pause it, and line up what follows. `listOnly`: a playlist. */
  const tap = (s: SongRow, list: SongRow[], listOnly = false) => {
    if (!s.audioUrl) return;
    autoCount.current = 0;
    if (player.id === s.id && only.current !== listOnly) {
      // The same song, tapped on a page that lines up different songs after it.
      only.current = listOnly;
      tapped.current = list;
      line();
    }
    if (player.id !== s.id) {
      only.current = listOnly;
      tapped.current = list.filter((x) => x.id === s.id || x.hearthHref !== null);
      line();
      played.current = new Set([s.id]);
      history.current = [s];
      roll.current = Math.random();
      auto.current = false;
      setSong(s);
      refreshHearthSongs();
    }
    player.toggle(s.id, s.audioUrl);
  };

  const next = () => {
    const n = player.id ? take(player.id, true) : null;
    if (!n) return;
    if (n.id === player.id) player.seek(0);
    else player.toggle(n.id, n.src);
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
    setSong(prev);
    player.toggle(prev.id, prevSrc);
  };

  return {
    player,
    /** The song that is on, or null when nothing is. */
    song: player.id ? song : null,
    tap,
    next,
    previous,
    shuffle,
    setShuffle: (on: boolean) => writePrefs({ shuffle: on, repeatOne }),
    repeatOne,
    setRepeatOne: (on: boolean) => writePrefs({ shuffle, repeatOne: on }),
  };
}
