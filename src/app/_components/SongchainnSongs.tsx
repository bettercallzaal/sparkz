"use client";

import { useState } from "react";
import Flame from "./Flame";
import SparkCount from "./SparkCount";
import { nextRepeat, type Repeat } from "@/lib/play-queue";
import { usePlayQueue } from "./usePlayQueue";
import { clock, type SongAudio } from "./useSongAudio";

// A SONGCHAINN artist's songs on their Hearth (or the day's top 10 on the Torch page): tap a
// song and SONGCHAINN's own player opens in place, one at a time, sandboxed like every other
// player on Sparkz (MediaEmbed.tsx). Nothing third-party loads until somebody presses play.
// "Back" is a free support signal sent through /api/partners/songchainn/support, and it
// counts on SONGCHAINN too. Every address here was built on the server from checked slugs.

export const SANDBOX = "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation";

export interface SongRow {
  id: string;
  title: string;
  artist: string;
  artwork: string | null;
  embedUrl: string;
  /** The song file Sparkz plays itself; without one, SONGCHAINN's player opens instead. */
  audioUrl?: string | null;
  pageUrl: string;
  /** All-time streams on SONGCHAINN. */
  plays: number;
  playsLabel: string;
  /** Shown before the title on a ranked list. */
  rank?: number;
  /** Streams in the last seven days, for the daily top 10. */
  weekLabel?: string;
  /** The Hearth this song lives on, when the list spans artists. */
  hearthHref?: string | null;
}

type BackState = "idle" | "busy" | "done" | "signin" | "error";

export function BackButton({ songId, title }: { songId: string; title: string }) {
  const [state, setState] = useState<BackState>("idle");
  const [note, setNote] = useState<string | null>(null);

  const back = async () => {
    setState("busy");
    try {
      const res = await fetch("/api/partners/songchainn/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "song", id: songId }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; data?: { counted?: boolean } } | null;
      if (res.status === 401) {
        setState("signin");
        setNote("Sign in to back this song.");
        return;
      }
      if (!res.ok || !json?.ok) {
        setState("error");
        setNote(json?.error ?? "Could not back it. Try again.");
        return;
      }
      setState("done");
      setNote(json.data?.counted ? `You are backing ${title}. It counts on SONGCHAINN too.` : "You already back this song. Once per person.");
    } catch {
      setState("error");
      setNote("Could not back it. Try again.");
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => void back()}
        disabled={state === "busy" || state === "done"}
        aria-label={`Back ${title}`}
        className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors ${
          state === "done" ? "spark-glow border-accent bg-accent/15 text-accent" : "border-border text-muted hover:border-accent hover:text-foreground"
        }`}
      >
        <Flame className={`h-3.5 w-3.5 ${state === "done" ? "flame-pop" : ""}`} />
        {state === "done" ? "Backed" : state === "busy" ? "Backing" : "Back"}
      </button>
      {note ? (
        <span role="status" className="max-w-[14rem] text-right text-[11px] text-muted">
          {state === "signin" ? <a href="/profile" className="text-accent hover:underline">{note}</a> : note}
        </span>
      ) : null}
    </div>
  );
}

/** Previous, Shuffle, Repeat (off, all, one) and Next for Sparkz's own player. */
export function QueueControls({
  shuffle,
  onShuffle,
  onNext,
  onPrev,
  repeat = "off",
  onRepeat,
}: {
  shuffle: boolean;
  onShuffle: (on: boolean) => void;
  onNext?: () => void;
  onPrev?: () => void;
  repeat?: Repeat;
  onRepeat?: (r: Repeat) => void;
}) {
  const pill = "inline-flex min-h-9 items-center rounded-full border px-3 text-xs font-medium transition-colors";
  const off = "border-border text-muted hover:border-accent hover:text-foreground";
  const lit = "border-accent bg-accent/15 text-accent";
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {onPrev ? (
        <button type="button" onClick={onPrev} className={`${pill} ${off}`}>
          Previous
        </button>
      ) : null}
      <button type="button" onClick={() => onShuffle(!shuffle)} aria-pressed={shuffle} className={`${pill} ${shuffle ? lit : off}`}>
        {shuffle ? "Shuffle on" : "Shuffle"}
      </button>
      {onRepeat ? (
        <button
          type="button"
          onClick={() => onRepeat(nextRepeat(repeat))}
          aria-pressed={repeat !== "off"}
          aria-label={repeat === "off" ? "Repeat is off" : repeat === "all" ? "Repeat all songs" : "Repeat this song"}
          className={`${pill} ${repeat === "off" ? off : lit}`}
        >
          {repeat === "off" ? "Repeat" : repeat === "all" ? "Repeat all" : "Repeat one"}
        </button>
      ) : null}
      {onNext ? (
        <button type="button" onClick={onNext} className={`${pill} ${off}`}>
          Next
        </button>
      ) : null}
    </div>
  );
}

/** A thin bar for the song that is playing: time, and a slider to move through it. */
export function SongProgress({ player, title }: { player: SongAudio; title: string }) {
  return (
    <div className="flex items-center gap-2 text-[11px] tabular-nums text-muted">
      <span>{clock(player.time)}</span>
      <input
        type="range"
        min={0}
        max={player.duration || 0}
        step={1}
        value={Math.min(player.time, player.duration || 0)}
        onChange={(e) => player.seek(Number(e.target.value))}
        aria-label={`Move through ${title}`}
        className="h-1 min-w-0 flex-1 cursor-pointer accent-[var(--accent)]"
      />
      <span>{player.duration ? clock(player.duration) : "-:--"}</span>
    </div>
  );
}

export default function SongchainnSongs({ songs, label }: { songs: SongRow[]; label: string }) {
  const [playing, setPlaying] = useState<string | null>(null);
  const { player, tap, next, previous, hasNext, hasPrev, shuffle, setShuffle, repeat, setRepeat } = usePlayQueue();
  if (songs.length === 0) return null;

  return (
    <>
    {songs.filter((s) => s.audioUrl).length > 1 ? (
      <div className="mb-2 flex justify-end">
        <QueueControls shuffle={shuffle} onShuffle={setShuffle} onNext={hasNext ? next : undefined} onPrev={hasPrev ? previous : undefined} repeat={repeat} onRepeat={setRepeat} />
      </div>
    ) : null}
    <ol className="divide-y divide-border" aria-label={label}>
      {songs.map((s) => {
        const own = !!s.audioUrl;
        const open = own ? player.id === s.id : playing === s.id;
        const sounding = own ? open && !player.paused : open;
        return (
          <li key={s.id} className={`py-2 ${s.rank && s.rank <= 3 ? "spark-row" : ""}`}>
            <div className="flex items-center gap-3">
              {s.rank ? (
                <span className={`w-6 shrink-0 text-center text-sm font-bold tabular-nums ${s.rank <= 3 ? "text-accent" : "text-muted"}`}>{s.rank}</span>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  if (s.audioUrl) {
                    setPlaying(null);
                    tap(s, songs);
                  } else {
                    player.stop();
                    setPlaying(open ? null : s.id);
                  }
                }}
                aria-label={sounding ? `Pause ${s.title}` : `Play ${s.title}`}
                className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-black/40"
              >
                {s.artwork ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.artwork} alt="" loading="lazy" className="h-full w-full object-cover" />
                ) : null}
                <span className="absolute inset-0 grid place-items-center bg-black/35 text-white opacity-90 group-hover:bg-black/50">
                  {sounding ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>
                  )}
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <a href={s.pageUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-medium hover:text-accent">
                  {s.title}
                </a>
                <p className="truncate text-xs text-muted">
                  {s.hearthHref ? <a href={s.hearthHref} className="hover:text-foreground">{s.artist}</a> : s.artist}
                  {s.weekLabel ? ` · ${s.weekLabel} this week` : ""}
                </p>
                <SparkCount n={s.plays} className="text-sm" />
              </div>
              <BackButton songId={s.id} title={s.title} />
            </div>
            {open && own ? (
              <div className="mt-2">
                <SongProgress player={player} title={s.title} />
                {player.error ? <p className="mt-1 text-[11px] text-muted">This song would not load here. <a href={s.pageUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Play it on SONGCHAINN</a></p> : null}
              </div>
            ) : open ? (
              <div className="mt-2 overflow-hidden rounded-lg border border-border bg-card">
                <iframe
                  src={s.embedUrl}
                  title={`${s.title} by ${s.artist}`}
                  height={170}
                  className="block w-full"
                  sandbox={SANDBOX}
                  allow="autoplay; encrypted-media"
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
    </>
  );
}
