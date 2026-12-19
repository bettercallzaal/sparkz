"use client";

import { useRef, useState } from "react";
import { buildQueue, nextSong } from "@/lib/play-queue";
import type { SongRow } from "./SongchainnSongs";
import { useSongAudio } from "./useSongAudio";

// Keeps the music going: when a song ends the next one starts on the same audio element,
// which is what lets a phone play it without another tap (see play-queue.ts for the order).

export function usePlayQueue(onAdvance?: (s: SongRow) => void) {
  const queue = useRef<SongRow[]>([]);
  const played = useRef(new Set<string>());
  // True while the current song was started by the queue, not by a tap.
  const auto = useRef(false);
  const [shuffle, setShuffle] = useState(false);
  const [hasNext, setHasNext] = useState(false);

  const unplayed = () => queue.current.some((s) => !played.current.has(s.id));

  /** Takes the song after `fromId` and marks it played. */
  const take = (fromId: string) => {
    const s = nextSong(queue.current, fromId, played.current, shuffle);
    if (!s?.audioUrl) return null;
    auto.current = true;
    played.current.add(s.id);
    setHasNext(unplayed());
    onAdvance?.(s);
    return { id: s.id, src: s.audioUrl };
  };

  const player = useSongAudio((id, failed) => {
    // A song the person tapped that will not load stays put and says so.
    if (failed && !auto.current) return null;
    return take(id);
  });

  /** A tap on a song: play or pause it, and line up what follows. */
  const tap = (s: SongRow, list: SongRow[], rest: SongRow[] = []) => {
    if (!s.audioUrl) return;
    // A new song, or a replay of the one a finished run stopped on, lines up a fresh run.
    const over = player.paused && player.duration > 0 && player.time >= player.duration - 0.5;
    if (player.id !== s.id || over) {
      queue.current = buildQueue(list, rest);
      played.current = new Set([s.id]);
      auto.current = false;
      setHasNext(unplayed());
    }
    player.toggle(s.id, s.audioUrl);
  };

  const next = () => {
    const n = player.id ? take(player.id) : null;
    if (n) player.toggle(n.id, n.src);
  };

  return { player, tap, next, hasNext: hasNext && player.id !== null, shuffle, setShuffle };
}
