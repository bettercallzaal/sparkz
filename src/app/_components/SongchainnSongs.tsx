"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Flame from "./Flame";
import PulseInfo from "./PulseInfo";
import SparkCount from "./SparkCount";
import { BACKED_KEY, currentBackerIds, onSessionChange, sessionStamp } from "@/lib/auth-session-client";
import { songPageOf } from "@/lib/playlists";
import { SONGCHAINN_HEARTH } from "@/lib/songchainn-site";
import { useSongPlayer } from "./SongPlayer";
import { clock, type SongAudio } from "./useSongAudio";

// A SONGCHAINN artist's songs on their Hearth (or the day's top 10 on the Torch page): tap a
// song and Sparkz's own player starts (SongBar.tsx, at the bottom of every page). A song without
// a file Sparkz may play opens SONGCHAINN's player in place, sandboxed like every other player
// on Sparkz (MediaEmbed.tsx). Nothing third-party loads until somebody presses play.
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
  /** All-time streams on SONGCHAINN. */
  plays: number;
  playsLabel: string;
  /** All-time pulses on SONGCHAINN, "48 pulses". Null: none yet. */
  pulsesLabel?: string | null;
  /** Shown before the title on a ranked list. */
  rank?: number;
  /** Streams in the last seven days, for the daily top 10. */
  weekLabel?: string;
  /** The Hearth this song lives on, when the list spans artists. Null: no open Hearth. */
  hearthHref?: string | null;
}

/** Where a song's name leads: its own page, or a Hearth when it has none (Zaal, 31 Dec 2026: "every song needs a proper link"). */
export const songHref = (s: SongRow) => songPageOf(s) ?? s.hearthHref ?? SONGCHAINN_HEARTH;

type BackState = "idle" | "busy" | "done" | "signin" | "error";

/**
 * Songs backed from this browser, so "Backed" shows on the next visit too (Zaal, 21 Dec).
 * One list per account id (BACKED_KEY:<id>): a browser can be shared, so a list with no
 * account on it belongs to nobody and is not read. A list is removed on sign-out and when
 * another account is seen (clearBacked).
 */
export { BACKED_KEY };

/** The backed song ids kept in this browser; anything unreadable counts as none. */
export function readBacked(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(-500) : [];
  } catch {
    return [];
  }
}

function storedBacked(id: string): string[] {
  try {
    return readBacked(window.localStorage.getItem(`${BACKED_KEY}:${id}`));
  } catch {
    return [];
  }
}

function rememberBacked(songId: string, accountIds: string[]) {
  try {
    for (const id of accountIds) {
      const songs = storedBacked(id);
      if (!songs.includes(songId)) window.localStorage.setItem(`${BACKED_KEY}:${id}`, JSON.stringify([...songs, songId].slice(-500)));
    }
  } catch {}
}

function forgetBacked(accountIds: string[]) {
  try {
    for (const id of accountIds) window.localStorage.removeItem(`${BACKED_KEY}:${id}`);
  } catch {}
}

export function BackButton({ songId, title }: { songId: string; title: string }) {
  const [state, setState] = useState<BackState>("idle");
  const [note, setNote] = useState<string | null>(null);
  const pathname = usePathname();
  // Whose "Backed" is on screen.
  const backedBy = useRef<string[]>([]);
  // Counts the session checks started, and the sign-ins and sign-outs heard, so that an
  // answer for an account that has since gone is not used.
  const checks = useRef(0);
  const switches = useRef(0);

  // Show Backed only for the signed-in account. Asked again on a new page, on a sign-in or
  // sign-out, and when the tab is returned to, because the player bar's button stays
  // mounted while accounts change.
  useEffect(() => {
    let live = true;
    const check = async () => {
      const asked = ++checks.current;
      const ids = await currentBackerIds();
      // Only the newest answer counts: an older one may be for the account before.
      if (!live || asked !== checks.current || !ids) return;
      const mine = ids.some((id) => backedBy.current.includes(id) || storedBacked(id).includes(songId));
      backedBy.current = mine ? ids : [];
      setState((s) => (s === "busy" ? s : mine ? "done" : s === "done" ? "idle" : s));
    };
    // After a sign-in or sign-out the old "Backed" comes off at once: if the read that
    // follows fails, "Back" is the safe thing to show.
    const changed = () => {
      switches.current++;
      setState((s) => (s === "done" ? "idle" : s));
      setNote(null);
      void check();
    };
    void check();
    window.addEventListener("focus", check);
    const unsubscribe = onSessionChange(changed);
    return () => {
      live = false;
      unsubscribe();
      window.removeEventListener("focus", check);
    };
  }, [songId, pathname]);

  const back = async () => {
    setState("busy");
    const switchesBefore = switches.current;
    const stampBefore = sessionStamp();
    try {
      const res = await fetch("/api/partners/songchainn/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "song", id: songId }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; data?: { counted?: boolean; backerIds?: string[] } } | null;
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
      const accepted = json.data?.backerIds ?? [];
      // Ask who is here now, and ask again if a newer check started while waiting.
      let asked: number;
      let viewer: string[] | null;
      do {
        asked = checks.current;
        viewer = await currentBackerIds();
      } while (asked !== checks.current);
      // With no answer, the accepted account is shown as here still, unless there has been a
      // sign-in or sign-out since the tap, but nothing is saved.
      // The stored stamp also shows a change made in another tab after this button has left
      // the page, and one made after the read above was answered.
      const changed = sessionStamp() !== stampBefore;
      if (changed) forgetBacked(accepted);
      const gone = changed || (viewer ? !viewer.some((id) => accepted.includes(id)) : switches.current !== switchesBefore);
      if (gone) {
        const mine = !!viewer && viewer.some((id) => storedBacked(id).includes(songId));
        backedBy.current = mine && viewer ? viewer : [];
        setState(mine ? "done" : "idle");
        setNote(null);
        return;
      }
      // Saved only while the account the server accepted is still here: after a sign-out or
      // an account switch nothing of theirs is left in the browser.
      if (viewer) rememberBacked(songId, accepted);
      backedBy.current = accepted;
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
        className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-2 text-xs sm:px-3 font-medium transition-colors ${
          state === "done" ? "spark-glow border-accent bg-accent/15 text-accent" : "border-border text-muted hover:border-accent hover:text-foreground"
        }`}
      >
        <Flame className={`h-3.5 w-3.5 ${state === "done" ? "flame-pop" : ""}`} />
        {state === "done" ? "Backed" : state === "busy" ? "Backing" : "Back"}
      </button>
      {note && state !== "idle" ? (
        <span role="status" className="max-w-[14rem] text-right text-[11px] text-muted">
          {state === "signin" ? <Link href="/profile" className="text-accent hover:underline">{note}</Link> : note}
        </span>
      ) : null}
    </div>
  );
}

/** Previous, Shuffle, Repeat this song and Next for Sparkz's own player. */
export function QueueControls({
  shuffle,
  onShuffle,
  onNext,
  onPrev,
  repeatOne,
  onRepeatOne,
}: {
  shuffle: boolean;
  onShuffle: (on: boolean) => void;
  onNext: () => void;
  onPrev: () => void;
  repeatOne: boolean;
  onRepeatOne: (on: boolean) => void;
}) {
  const pill = "inline-flex min-h-9 items-center rounded-full border px-3 text-xs font-medium transition-colors";
  const off = "border-border text-muted hover:border-accent hover:text-foreground";
  const lit = "border-accent bg-accent/15 text-accent";
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <button type="button" onClick={onPrev} className={`${pill} ${off}`}>
        Previous
      </button>
      <button type="button" onClick={() => onShuffle(!shuffle)} aria-pressed={shuffle} className={`${pill} ${shuffle ? lit : off}`}>
        {shuffle ? "Shuffle on" : "Shuffle"}
      </button>
      <button type="button" onClick={() => onRepeatOne(!repeatOne)} aria-pressed={repeatOne} aria-label="Repeat this song" className={`${pill} ${repeatOne ? lit : off}`}>
        {repeatOne ? "Repeat one" : "Repeat"}
      </button>
      <button type="button" onClick={onNext} className={`${pill} ${off}`}>
        Next
      </button>
    </div>
  );
}

/** Volume for Sparkz's own player, kept in this browser. Left out on phones that only use their side buttons. */
export function VolumeControl({ player }: { player: SongAudio }) {
  if (!player.volumeWorks) return null;
  return (
    <label className="flex items-center gap-2 text-[11px] text-muted">
      <span>Volume</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={player.volume}
        onChange={(e) => player.setVolume(Number(e.target.value))}
        aria-label="Volume"
        className="h-1 w-24 cursor-pointer accent-[var(--accent)]"
      />
    </label>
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
  const { player, tap } = useSongPlayer();
  if (songs.length === 0) return null;

  return (
    <ol className="divide-y divide-border" aria-label={label}>
      {songs.map((s) => {
        const own = !!s.audioUrl;
        const open = own ? player.id === s.id : playing === s.id;
        const sounding = own ? open && !player.paused : open;
        return (
          <li key={s.id} className={`py-2 ${s.rank && s.rank <= 3 ? "spark-row" : ""}`}>
            <div className="flex items-center gap-2 max-[350px]:gap-1.5 sm:gap-3">
              {s.rank ? (
                <span className={`w-6 shrink-0 text-center text-sm font-bold tabular-nums ${s.rank <= 3 ? "text-accent" : "text-muted"} max-sm:w-5`}>{s.rank}</span>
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
                className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-black/40 max-[350px]:h-11 max-[350px]:w-11"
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
                <Link href={songHref(s)} className="block text-sm font-medium leading-tight max-[350px]:text-[13px] hover:text-accent [overflow-wrap:anywhere] sm:truncate">
                  {s.title}
                </Link>
                <p className="text-xs text-muted sm:truncate">
                  {s.hearthHref ? <Link href={s.hearthHref} className="hover:text-foreground">{s.artist}</Link> : s.artist}
                  {s.weekLabel ? ` · ${s.weekLabel} this week` : ""}
                </p>
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <SparkCount songId={s.id} n={s.plays} className="text-sm" />
                  {s.pulsesLabel ? <PulseInfo className="whitespace-nowrap text-xs text-muted">{s.pulsesLabel}</PulseInfo> : null}
                </span>
              </div>
              <BackButton songId={s.id} title={s.title} />
            </div>
            {open && !own ? (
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
  );
}
