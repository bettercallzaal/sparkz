"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { haptic, nativeShare } from "@/lib/native";
import { hideNativeTabBar } from "@/lib/native-tab-bar";
import { closesSheet, playedPercent } from "@/lib/player-sheet";
import { BackButton, songHref, VolumeControl, type SongRow } from "./SongchainnSongs";
import SongDownload from "./SongDownload";
import SongIcon, { SongCover } from "./SongIcons";
import { useSongPlayer } from "./SongPlayer";
import SparkCount from "./SparkCount";
import { clock } from "./useSongAudio";

// The full player (Zaal, 31 Dec 2026: "I wanna click on that and it bring up a player"). It
// slides up from the card (SongBar.tsx) and goes away with the arrow, a drag down or Escape.
// The music never stops for it. It is always on the page while a song is on, hidden and
// inert, so opening it is only a slide.

type Drag = { y: number; at: number; dy: number };

export default function SongSheet({ song, open, onClose }: { song: SongRow; open: boolean; onClose: () => void }) {
  const { player, next, previous, shuffle, setShuffle, repeatOne, setRepeatOne } = useSongPlayer();
  const sheet = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLButtonElement>(null);
  const drag = useRef<Drag | null>(null);
  const [copied, setCopied] = useState(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    void hideNativeTabBar(true);
    arrow.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close.current();
      if (e.key !== "Tab") return;
      // Tab goes round inside the player, not to the page behind it.
      const all = [...(sheet.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input") ?? [])];
      const first = all[0];
      const last = all[all.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      root.style.overflow = overflow;
      void hideNativeTabBar(false);
      before?.focus?.({ preventScroll: true });
    };
  }, [open]);

  // Drag down to close. Only the top and the cover take the drag, so the time line and the
  // buttons keep their own touches.
  const move = (dy: number | null) => {
    const el = sheet.current;
    if (!el) return;
    el.dataset.drag = dy === null ? "false" : "true";
    el.style.transform = dy === null ? "" : `translateY(${dy}px)`;
  };
  const dragging = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("a, button")) return;
      drag.current = { y: e.clientY, at: e.timeStamp, dy: 0 };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d) return;
      d.dy = Math.max(0, e.clientY - d.y);
      move(d.dy);
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      move(null);
      if (closesSheet(d.dy, e.timeStamp - d.at, sheet.current?.offsetHeight ?? 0)) onClose();
    },
    onPointerCancel: () => {
      drag.current = null;
      move(null);
    },
  };

  const share = async () => {
    const opts = { title: song.title, text: `${song.title} by ${song.artist}`, url: `${window.location.origin}${songHref(song)}` };
    if (await nativeShare(opts)) return;
    try {
      if (navigator.share) return await navigator.share(opts);
      await navigator.clipboard.writeText(opts.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Closed without sharing.
    }
  };

  const src = song.audioUrl ?? "";
  const loading = !player.paused && player.time === 0 && !player.error;
  const onPrevious = () => {
    void haptic();
    previous();
  };
  const onNext = () => {
    void haptic();
    next();
  };

  return (
    <div
      ref={sheet}
      id="song-sheet"
      role="dialog"
      aria-modal="true"
      aria-label={`Player: ${song.title} by ${song.artist}`}
      className="song-sheet"
      data-open={open}
      data-paused={player.paused}
      inert={!open}
    >
      {song.artwork ? (
        // eslint-disable-next-line @next/next/no-img-element -- the same cover, blurred
        <img src={song.artwork} alt="" aria-hidden className="song-sheet-glow" />
      ) : null}
      <div aria-hidden className="song-sheet-shade" />
      <div className="song-sheet-in">
        <div className="song-sheet-head song-sheet-drag -mx-2.5 flex items-center justify-between" {...dragging}>
          <button ref={arrow} type="button" onClick={onClose} aria-label="Close the player" className="song-btn">
            <SongIcon name="down" size={26} />
          </button>
          <p className="text-sm font-medium" role="status">
            {copied ? "Link copied" : "Now playing"}
          </p>
          <button type="button" onClick={() => void share()} aria-label={`Share ${song.title}`} className="song-btn">
            <SongIcon name="share" size={22} />
          </button>
        </div>

        <div className="song-sheet-art song-sheet-drag" {...dragging}>
          <SongCover key={song.id} src={song.artwork} />
        </div>

        <div className="song-sheet-main min-w-0">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="line-clamp-2 text-2xl font-bold leading-tight">{song.title}</h2>
              <Link href={songHref(song)} onClick={onClose} className="mt-1 inline-block max-w-full truncate py-1 text-base text-muted hover:text-foreground">
                {song.artist}
              </Link>
            </div>
            <div className="flex shrink-0 items-start gap-1 pt-1">
              <SongDownload key={`save-${song.id}`} song={song} />
              <BackButton key={song.id} songId={song.id} title={song.title} />
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={player.duration || 0}
            step={1}
            value={Math.min(player.time, player.duration || 0)}
            onChange={(e) => player.seek(Number(e.target.value))}
            disabled={!player.duration}
            aria-label={`Move through ${song.title}`}
            aria-valuetext={`${clock(player.time)} of ${clock(player.duration)}`}
            className="song-seek mt-3 block"
            style={{ "--at": `${playedPercent(player.time, player.duration)}%` } as React.CSSProperties}
          />
          <div className="flex justify-between text-xs tabular-nums text-muted">
            <span>{clock(player.time)}</span>
            <span>{player.duration ? clock(player.duration) : "-:--"}</span>
          </div>

          <div className="mt-2 flex items-center justify-between">
            <button type="button" onClick={() => setShuffle(!shuffle)} aria-pressed={shuffle} aria-label="Shuffle" className="song-btn -ml-2.5">
              <SongIcon name="shuffle" />
            </button>
            <button type="button" onClick={onPrevious} aria-label="Previous song" className="song-btn">
              <SongIcon name="previous" size={32} />
            </button>
            <button
              type="button"
              onClick={() => {
                void haptic();
                player.toggle(song.id, src);
              }}
              aria-label={player.paused ? `Play ${song.title}` : `Pause ${song.title}`}
              data-loading={loading}
              className="song-play"
            >
              <SongIcon name={player.paused ? "play" : "pause"} size={34} />
            </button>
            <button type="button" onClick={onNext} aria-label="Next song" className="song-btn">
              <SongIcon name="next" size={32} />
            </button>
            <button type="button" onClick={() => setRepeatOne(!repeatOne)} aria-pressed={repeatOne} aria-label="Repeat this song" className="song-btn -mr-2.5">
              <SongIcon name="repeat" />
            </button>
          </div>

          <div className="mt-3 flex min-h-11 items-center justify-between gap-3">
            <SparkCount key={`count-${song.id}`} songId={song.id} n={song.plays} className="shrink-0 text-base" />
            <VolumeControl player={player} />
            <button
              type="button"
              onClick={() => {
                onClose();
                player.stop();
              }}
              className="-mr-2 shrink-0 px-2 text-sm font-medium text-muted hover:text-foreground"
            >
              Stop
            </button>
          </div>
          <p role="status" className="min-h-5 text-xs text-muted">
            {player.error ? "This song would not load." : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
