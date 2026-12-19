"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { heardStep, PLAY_COUNTS_AFTER_SECONDS, PLAY_REPORT_URL } from "@/lib/song-audio";

// One audio element for a page, played by Sparkz itself, so one tap on a cover starts the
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
}

/** Sent on `window` when somebody opens an embedded player (MediaEmbed.tsx). */
export const OTHER_PLAYER_EVENT = "sparkz:other-player";

export interface UpNext {
  id: string;
  src: string;
}

/** `upNext` is asked when the current song ends, or (failed) will not load. */
export function useSongAudio(upNext?: (id: string, failed: boolean) => UpNext | null): SongAudio {
  const finished = useRef<((id: string, failed: boolean) => void) | null>(null);
  const el = useRef<HTMLAudioElement | null>(null);
  const heard = useRef({ last: 0, total: 0, sent: false });
  const [id, setId] = useState<string | null>(null);
  const [paused, setPaused] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState(false);
  const current = useRef<string | null>(null);

  const audio = useCallback(() => {
    if (el.current) return el.current;
    const a = new Audio();
    a.preload = "none";
    a.addEventListener("play", () => setPaused(false));
    a.addEventListener("pause", () => setPaused(true));
    a.addEventListener("ended", () => {
      setPaused(true);
      if (current.current) finished.current?.(current.current, false);
    });
    a.addEventListener("error", () => {
      setError(true);
      if (current.current) finished.current?.(current.current, true);
    });
    a.addEventListener("loadedmetadata", () => setDuration(Number.isFinite(a.duration) ? a.duration : 0));
    a.addEventListener("timeupdate", () => {
      setTime(a.currentTime);
      const h = heard.current;
      h.total += heardStep(h.last, a.currentTime);
      h.last = a.currentTime;
      const song = current.current;
      if (!h.sent && song && h.total >= PLAY_COUNTS_AFTER_SECONDS) {
        h.sent = true;
        void fetch(PLAY_REPORT_URL, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ song, player: "sparkz" }),
          keepalive: true,
        }).catch(() => {});
      }
    });
    el.current = a;
    return a;
  }, []);

  const toggle = useCallback(
    (songId: string, src: string) => {
      const a = audio();
      if (current.current === songId) {
        if (a.paused) void a.play().catch(() => setPaused(true));
        else a.pause();
        return;
      }
      current.current = songId;
      heard.current = { last: 0, total: 0, sent: false };
      setId(songId);
      setTime(0);
      setDuration(0);
      setError(false);
      a.src = src;
      void a.play().catch(() => setPaused(true));
    },
    [audio],
  );

  useEffect(() => {
    finished.current = (from, failed) => {
      const n = upNext?.(from, failed);
      if (n) toggle(n.id, n.src);
    };
  });

  const seek = useCallback((t: number) => {
    const a = el.current;
    if (!a) return;
    a.currentTime = t;
    heard.current.last = t;
  }, []);

  const stop = useCallback(() => {
    el.current?.pause();
    current.current = null;
    setId(null);
  }, []);

  // Sparkz's own song stops when another player on the page is opened, so only one is heard.
  useEffect(() => {
    const quiet = () => el.current?.pause();
    window.addEventListener(OTHER_PLAYER_EVENT, quiet);
    return () => {
      window.removeEventListener(OTHER_PLAYER_EVENT, quiet);
      quiet();
    };
  }, []);

  return { id, paused, time, duration, error, toggle, seek, stop };
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
