"use client";

import { useEffect, useRef } from "react";
import { bindLockScreen, lockScreenInfo } from "@/lib/lock-screen";
import { useSongPlayer } from "./SongPlayer";

/** Keeps the phone's lock screen in step with the player. Draws nothing on the page. */
export default function LockScreen() {
  const { player, song, next, previous } = useSongPlayer();
  const id = song?.id;
  const title = song?.title;
  const artist = song?.artist;
  const artwork = song?.artwork ?? null;

  // The buttons are set once per song, and always use the newest player.
  const now = useRef({ player, song, next, previous });
  useEffect(() => {
    now.current = { player, song, next, previous };
  });

  useEffect(() => {
    if (!id || !title || !artist || !("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    if (typeof MediaMetadata !== "undefined") {
      session.metadata = new MediaMetadata(lockScreenInfo({ title, artist, artwork }));
    }
    const setPlaying = (on: boolean) => {
      const { player: p, song: s } = now.current;
      if (s?.audioUrl && p.paused === on) p.toggle(s.id, s.audioUrl);
    };
    const unbind = bindLockScreen(session, {
      play: () => setPlaying(true),
      pause: () => setPlaying(false),
      next: () => now.current.next(),
      previous: () => now.current.previous(),
    });
    return () => {
      unbind();
      session.metadata = null;
    };
  }, [id, title, artist, artwork]);

  return null;
}
