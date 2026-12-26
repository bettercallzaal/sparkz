"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { retryDelayMs } from "@/lib/play-queue";
import { heardStep, PLAY_COUNTS_AFTER_SECONDS, PLAY_REPORT_URL } from "@/lib/song-audio";

// One audio element for the site (SongPlayer.tsx), played by Sparkz itself, so one tap on a cover starts the
// song (IMan, 14 Dec 2026: "i have to press play twice ... i tap on the artwork it plays").
// SONGCHAINN's embedded player could not start from that tap on every phone. play() is
// called inside the tap itself, which is what lets iPhones start sound. After 30 seconds
// heard, the play is reported to SONGCHAINN once, as its feed asks every player to.

export interface SongAudio {
  id: string | null;
  paused: boolean;
  time: number;
  duration: number;
  error: boolean;
  /** Start a song, or pause / resume it if it is the current one. Call from the tap. */
  toggle: (id: string, src: string) => void;
  seek: (t: number) => void;
  stop: () => void;
  /** 0 to 1, kept in this browser between visits. */
  volume: number;
  setVolume: (v: number) => void;
  /** False where the browser ignores a page's volume (iPhone and iPad), and until that is known. */
  volumeWorks: boolean;
}

/** Where the player's volume is kept in this browser. */
export const VOLUME_KEY = "sparkz:volume";

/** A stored volume, or full volume when there is none or it is not a number from 0 to 1. */
export function readVolume(raw: string | null): number {
  if (raw === null || raw.trim() === "") return 1;
  const v = Number(raw);
  return Number.isFinite(v) && v >= 0 && v <= 1 ? v : 1;
}

/**
 * Whether this browser lets a page set the volume. An iPhone does not: the level snaps back,
 * sometimes only a moment later, so it is read again after a tick (Zaal, 26 Dec 2026:
 * "Volume doesnt work on movile").
 */
export function checkVolumeWorks(
  a: { volume: number },
  done: (works: boolean) => void,
  later: (fn: () => void) => void = (fn) => void setTimeout(fn, 0),
): void {
  const tried = a.volume > 0.5 ? 0.25 : 0.75;
  try {
    a.volume = tried;
  } catch {
    done(false);
    return;
  }
  later(() => done(Math.abs(a.volume - tried) < 0.01));
}

/** Sent on `window` when somebody opens an embedded player (MediaEmbed.tsx). */
export const OTHER_PLAYER_EVENT = "sparkz:other-player";

export interface UpNext {
  id: string;
  src: string;
}

/** A song that has not moved for this long is stuck (a dropped connection), and is skipped. */
const STUCK_MS = 45_000;

/**
 * `upNext` is asked when the current song ends, or (failed) will not load or got stuck; `heard`
 * is whether any of it played.
 * `mayReport` says whether a play still counts for SONGCHAINN (REPORT_LIMIT, play-queue.ts).
 * `onCounted` is told when SONGCHAINN accepted a play of that song.
 */
export function useSongAudio(
  upNext: (id: string, failed: boolean, heard: boolean) => UpNext | null,
  mayReport: () => boolean,
  onCounted: (id: string) => void,
): SongAudio {
  const counts = useRef(mayReport);
  const counted = useRef(onCounted);
  const misses = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const movedAt = useRef(0);
  const finished = useRef<((id: string, failed: boolean, heard: boolean) => void) | null>(null);
  const el = useRef<HTMLAudioElement | null>(null);
  const listened = useRef({ last: 0, total: 0, sent: false });
  const [id, setId] = useState<string | null>(null);
  const [paused, setPaused] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState(false);
  const [volume, setVolumeState] = useState(1);
  const [volumeWorks, setVolumeWorks] = useState(false);
  const vol = useRef(1);
  const current = useRef<string | null>(null);

  // The song will not play: say so, wait a little (longer each time in a row), then move on.
  const missed = useCallback(() => {
    const song = current.current;
    if (!song) return;
    const heard = (el.current?.currentTime ?? 0) > 0;
    setError(true);
    clearTimeout(retry.current);
    retry.current = setTimeout(() => {
      if (current.current === song) finished.current?.(song, true, heard);
    }, retryDelayMs(misses.current++));
  }, []);

  const audio = useCallback(() => {
    if (el.current) return el.current;
    const a = new Audio();
    a.preload = "none";
    a.volume = vol.current;
    a.addEventListener("play", () => {
      movedAt.current = Date.now();
      setPaused(false);
    });
    a.addEventListener("playing", () => {
      misses.current = 0;
    });
    a.addEventListener("pause", () => setPaused(true));
    a.addEventListener("ended", () => {
      setPaused(true);
      if (current.current) finished.current?.(current.current, false, true);
    });
    a.addEventListener("error", missed);
    a.addEventListener("loadedmetadata", () => setDuration(Number.isFinite(a.duration) ? a.duration : 0));
    a.addEventListener("timeupdate", () => {
      movedAt.current = Date.now();
      setTime(a.currentTime);
      const h = listened.current;
      h.total += heardStep(h.last, a.currentTime);
      h.last = a.currentTime;
      const song = current.current;
      if (!h.sent && song && h.total >= PLAY_COUNTS_AFTER_SECONDS) {
        h.sent = true;
        if (!counts.current()) return;
        void fetch(PLAY_REPORT_URL, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ song, player: "sparkz" }),
          keepalive: true,
        })
          .then((res) => {
            if (res.ok) counted.current(song);
          })
          .catch(() => {});
      }
    });
    el.current = a;
    return a;
  }, [missed]);

  const toggle = useCallback(
    (songId: string, src: string) => {
      const a = audio();
      clearTimeout(retry.current);
      if (current.current === songId) {
        if (a.paused) void a.play().catch(() => setPaused(true));
        else a.pause();
        return;
      }
      current.current = songId;
      listened.current = { last: 0, total: 0, sent: false };
      setId(songId);
      setTime(0);
      setDuration(0);
      setError(false);
      movedAt.current = Date.now();
      a.src = src;
      void a.play().catch(() => setPaused(true));
    },
    [audio],
  );

  useEffect(() => {
    finished.current = (from, failed, heard) => {
      const n = upNext(from, failed, heard);
      if (!n) return;
      // The same song again: toggle() would read that as a tap to pause.
      if (n.id === current.current) current.current = null;
      toggle(n.id, n.src);
    };
    counts.current = mayReport;
    counted.current = onCounted;
  });

  useEffect(() => {
    const t = setInterval(() => {
      const a = el.current;
      if (!a || a.paused || a.error || !current.current) return;
      if (Date.now() - movedAt.current < STUCK_MS) return;
      movedAt.current = Date.now();
      missed();
    }, 5000);
    return () => {
      clearInterval(t);
      clearTimeout(retry.current);
    };
  }, [missed]);

  const seek = useCallback((t: number) => {
    const a = el.current;
    if (!a) return;
    a.currentTime = t;
    listened.current.last = t;
  }, []);

  const stop = useCallback(() => {
    clearTimeout(retry.current);
    el.current?.pause();
    current.current = null;
    setId(null);
  }, []);

  // Sparkz's own song stops when another player is opened, so only one is heard.
  useEffect(() => {
    const quiet = () => el.current?.pause();
    window.addEventListener(OTHER_PLAYER_EVENT, quiet);
    return () => {
      window.removeEventListener(OTHER_PLAYER_EVENT, quiet);
      quiet();
    };
  }, []);

  // The volume this browser last used, read after the first render so the server and the
  // browser draw the same page.
  useEffect(() => {
    let stored: string | null = null;
    try { stored = window.localStorage.getItem(VOLUME_KEY); } catch {}
    const v = readVolume(stored);
    vol.current = v;
    // Read once from this browser after hydration, so the server and browser match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVolumeState(v);
    if (el.current) el.current.volume = v;
  }, []);

  // Tried on a spare audio element, never on the one that plays.
  useEffect(() => {
    let here = true;
    checkVolumeWorks(new Audio(), (works) => {
      if (here) setVolumeWorks(works);
    });
    return () => {
      here = false;
    };
  }, []);

  const setVolume = useCallback((v: number) => {
    const next = Math.min(1, Math.max(0, v));
    vol.current = next;
    setVolumeState(next);
    if (el.current) el.current.volume = next;
    try { window.localStorage.setItem(VOLUME_KEY, String(next)); } catch {}
  }, []);

  return { id, paused, time, duration, error, toggle, seek, stop, volume, setVolume, volumeWorks };
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
