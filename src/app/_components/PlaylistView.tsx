"use client";

import Link from "next/link";
import type { LinkedSong } from "@/lib/listen";
import ShareButton from "./ShareButton";
import { SONGCHAINN_HEARTH } from "@/lib/songchainn-site";
import { useSongPlayer } from "./SongPlayer";

// A playlist, or one song on its own address (IMan, 31 Dec 2026: "he just plays"). One big
// Play button starts it in Sparkz's own player (SongBar.tsx); every song has its own link.

const PLAY = "M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z";
const PAUSE = "M7 5h3a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm7 0h3a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z";

function Icon({ on, size }: { on: boolean; size: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d={on ? PAUSE : PLAY} /></svg>;
}

// The note shows until the picture has loaded, and stays when there is no picture.
function Cover({ src, eager = false }: { src: string | null; eager?: boolean }) {
  return (
    <span className="relative grid h-full w-full place-items-center bg-card text-muted">
      <svg width="35%" viewBox="0 0 24 24" fill="currentColor" aria-hidden className="opacity-40"><path d="M9 17.5V6.2a1 1 0 0 1 .8-1l8-1.6a1 1 0 0 1 1.2 1V15a2.75 2.75 0 1 1-2-2.65V8.1l-6 1.2v8.2a2.75 2.75 0 1 1-2-2.65Z" /></svg>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" loading={eager ? "eager" : "lazy"} className="absolute inset-0 h-full w-full object-cover" /> : null}
    </span>
  );
}

/** Shown when the songs could not be read, so a failed read never looks like an empty list. */
export function SongsUnread() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">The songs could not load</h1>
      <p className="mt-2 text-sm text-muted">Refresh the page to try again.</p>
      <Link href="/listen" className="mt-6 inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm hover:border-accent">Open Listen</Link>
    </main>
  );
}

export default function PlaylistView({ title, note, path, songs, single = false }: {
  title: string;
  note?: string;
  path: string;
  songs: LinkedSong[];
  /** One song: the page is about it, and the music carries on into the rest of Sparkz after. */
  single?: boolean;
}) {
  const { player, tap } = useSongPlayer();
  const now = songs.find((s) => s.id === player.id) ?? null;
  const sounding = now !== null && !player.paused;
  const lead = now ?? songs[0];
  // The big button starts the list, or pauses and carries on with the song already playing.
  const start = () => tap(lead, songs, !single);
  const hearth = lead.hearthHref ?? SONGCHAINN_HEARTH;
  const covers = [...new Map(songs.map((s) => [s.artwork, s])).values()].slice(0, 4);
  const artists = [...new Set(songs.map((s) => s.artist))];

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:py-10">
      <header className="flex flex-col items-center gap-5 text-center sm:flex-row sm:items-end sm:gap-7 sm:text-left">
        <div className={`relative aspect-square w-52 shrink-0 overflow-hidden rounded-2xl border transition-[border-color,box-shadow] duration-500 max-[350px]:w-44 sm:w-56 ${sounding ? "spark-glow border-accent" : "border-border"}`}>
          {single || now || covers.length < 4 ? (
            <Cover key={lead.id} src={lead.artwork} eager />
          ) : (
            <div className="grid h-full w-full grid-cols-2 grid-rows-2">
              {covers.map((s) => <div key={s.id} className="min-h-0 min-w-0 overflow-hidden"><Cover src={s.artwork} eager /></div>)}
            </div>
          )}
        </div>
        <div className="min-w-0 max-w-full flex-1">
          <p className="text-xs font-medium text-accent">{single ? "Song" : `Playlist · ${songs.length} songs`}</p>
          <h1 className="mt-1 text-3xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-5xl">{title}</h1>
          <p className="mt-2 text-sm text-muted">
            {single ? <Link href={hearth} className="hover:text-foreground">{lead.artist}</Link> : note}
          </p>
          {single ? null : <p className="mt-1 text-sm text-muted">{artists.join(", ")}</p>}
          <div className="mt-5 flex items-center justify-center gap-3 sm:justify-start">
            <button type="button" onClick={start} aria-pressed={sounding} className="inline-flex min-h-14 items-center gap-2 rounded-full bg-accent px-8 text-lg font-bold text-black shadow-lg transition-transform hover:scale-[1.03] active:scale-95">
              <Icon on={sounding} size={24} />
              {sounding ? "Pause" : "Play"}
            </button>
            <ShareButton path={path} text={single ? `${lead.title} by ${lead.artist} on Sparkz` : `${title} playlist on Sparkz`} />
          </div>
        </div>
      </header>

      {single ? (
        <p className="mt-10 text-center text-sm sm:text-left">
          <Link href={hearth} className="inline-flex min-h-11 items-center text-accent hover:underline">More from {lead.artist}</Link>
        </p>
      ) : (
        <ol className="mt-8 space-y-1" aria-label={`${title} songs`}>
          {songs.map((s, i) => {
            const on = s.id === player.id;
            const live = on && !player.paused;
            return (
              <li key={s.id} className={`flex items-center gap-2 rounded-xl pr-1 transition-colors ${on ? "bg-white/10" : "hover:bg-white/5"}`}>
                <button type="button" onClick={() => tap(s, songs, true)} aria-label={`${live ? "Pause" : "Play"} ${s.title} by ${s.artist}`} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left">
                  <span className={`w-6 shrink-0 text-center text-sm tabular-nums ${on ? "text-accent" : "text-muted"}`}>{on ? <span className="inline-grid place-items-center"><Icon on={live} size={16} /></span> : i + 1}</span>
                  <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg"><Cover src={s.artwork} /></span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-medium ${on ? "text-accent" : ""}`}>{s.title}</span>
                    <span className="block truncate text-sm text-muted">{s.artist}</span>
                  </span>
                </button>
                <ShareButton path={s.path} text={`${s.title} by ${s.artist} on Sparkz`} className="shrink-0" />
              </li>
            );
          })}
        </ol>
      )}
    </main>
  );
}
