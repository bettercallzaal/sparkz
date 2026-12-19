"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import Avatar from "@/app/_components/Avatar";
import Flame from "@/app/_components/Flame";
import { BackButton, QueueControls, SANDBOX, SongProgress, type SongRow } from "@/app/_components/SongchainnSongs";
import { usePlayQueue } from "@/app/_components/usePlayQueue";
import SparkCount, { Embers, useOnScreen } from "@/app/_components/SparkCount";
import type { DirectoryItem } from "@/lib/directory";

// Listen (/explore?music=1), laid out the way SONGCHAINN's Discover page is: covers in rows
// that scroll sideways, each row with a name, never one long list (IMan, 14 Dec 2026). Top 10
// today, the Hearths, then a row per Hearth. One player, held at the bottom of the screen, is
// Sparkz's own audio, started inside the tap so one tap plays on every phone (useSongAudio.ts),
// and it reports each play to SONGCHAINN after 30 seconds heard. A song without a file Sparkz
// may play opens SONGCHAINN's own player instead. The words are Sparkz's own (IMan, 14 Dec 2026): an artist's
// page is a Hearth, SONGCHAINN is the Torch, and stream counts burn but still say streams.

export interface ListenArtistRow {
  name: string;
  href: string;
  image: string | null;
  /** All their streams on SONGCHAINN. */
  plays: number;
  songs: SongRow[];
}

export interface ListenData {
  top: SongRow[];
  artists: ListenArtistRow[];
}

/** Artists with fewer songs than this share one row, so no row holds a single cover. */
const OWN_ROW = 3;

function Shelf({ title, note, href, children }: { title: string; note?: string; href?: string; children: React.ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const move = (dir: 1 | -1) => list.current?.scrollBy({ left: dir * list.current.clientWidth * 0.8, behavior: "smooth" });
  const arrow = "hidden h-8 w-8 place-items-center rounded-full border border-border text-muted hover:border-accent hover:text-foreground sm:grid";
  return (
    <section className="mb-8" aria-label={title}>
      <div className="mb-3 flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{title}</h2>
          {note ? <p className="text-xs text-muted">{note}</p> : null}
        </div>
        {href ? (
          <Link href={href} aria-label={`Open the ${title} Hearth`} className="shrink-0 px-1 py-2 text-xs text-accent hover:underline">
            Open Hearth
          </Link>
        ) : null}
        <button type="button" onClick={() => move(-1)} aria-label={`Scroll ${title} back`} className={arrow}>&lsaquo;</button>
        <button type="button" onClick={() => move(1)} aria-label={`Scroll ${title} forward`} className={arrow}>&rsaquo;</button>
      </div>
      <ul ref={list} className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
        {children}
      </ul>
    </section>
  );
}

function SongCard({ song, playing, sounding, onPlay }: { song: SongRow; playing: boolean; sounding: boolean; onPlay: (s: SongRow) => void }) {
  const [ref, live] = useOnScreen<HTMLDivElement>();
  return (
    <div ref={ref}>
      <button
        type="button"
        onClick={() => onPlay(song)}
        aria-label={`${sounding ? "Pause" : "Play"} ${song.title} by ${song.artist}, ${song.plays} streams`}
        aria-pressed={playing}
        className={`group relative block aspect-square w-full overflow-hidden rounded-xl border bg-card ${playing ? "spark-glow border-accent" : "border-border"}`}
      >
        {song.artwork ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={song.artwork} alt="" loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-105" />
        ) : null}
        {song.rank ? (
          <span className="absolute left-2 top-2 grid h-7 min-w-7 place-items-center rounded-full bg-black/75 px-1.5 text-sm font-bold text-accent">{song.rank}</span>
        ) : null}
        <span aria-hidden className="fire-fade" />
        <Embers n={song.plays} live={live} burst={playing} />
        <SparkCount stacked n={song.plays} className="absolute bottom-2 left-2 text-base sm:text-lg" />
        <span className="absolute bottom-2 right-2 grid h-9 w-9 place-items-center rounded-full bg-accent text-black shadow-lg">
          {sounding ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>
          )}
        </span>
      </button>
      <p className="mt-2 truncate text-sm font-medium">{song.title}</p>
      <p className="truncate text-xs text-muted">
        {song.hearthHref ? <Link href={song.hearthHref} className="hover:text-foreground">{song.artist}</Link> : song.artist}
      </p>
    </div>
  );
}

export default function ListenClient({ top, artists, hearths }: ListenData & { hearths: DirectoryItem[] }) {
  const [q, setQ] = useState("");
  const [now, setNow] = useState<SongRow | null>(null);

  const own = artists.filter((a) => a.songs.length >= OWN_ROW);
  const shared = artists.filter((a) => a.songs.length < OWN_ROW).flatMap((a) => a.songs);
  const term = q.trim().toLowerCase();
  const found = term
    ? artists.flatMap((a) => a.songs.filter((s) => `${s.title} ${s.artist} ${a.name}`.toLowerCase().includes(term)))
    : [];
  // When one song ends the next starts, and the bar follows it.
  const { player, tap, next, previous, hasNext, hasPrev, shuffle, setShuffle, repeat, setRepeat } = usePlayQueue(setNow);
  const everything = [...top, ...own.flatMap((a) => a.songs), ...shared];
  // The tap itself starts the sound: Sparkz plays the file in the same tap, nothing to press next.
  const play = (s: SongRow, list: SongRow[]) => {
    if (s.audioUrl) tap(s, list, everything);
    else player.stop();
    setNow(s);
  };
  const close = () => {
    player.stop();
    setNow(null);
  };
  const ownAudio = !!now?.audioUrl;
  const card = (s: SongRow, list: SongRow[]) => (
    <SongCard song={s} playing={now?.id === s.id} sounding={now?.id === s.id && (s.audioUrl ? !player.paused : true)} onPlay={(x) => play(x, list)} />
  );
  const row = (songs: SongRow[]) => songs.map((s) => <li key={s.id} className="w-36 shrink-0 snap-start sm:w-44">{card(s, songs)}</li>);

  return (
    <>
    <main className={`mx-auto w-full max-w-5xl flex-1 px-4 py-8 ${now ? (ownAudio ? "pb-48" : "pb-56") : ""}`}>
      <div className="mb-5 flex items-center gap-2">
        <Flame className="h-7 w-7 flame-live" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Listen</h1>
          <p className="text-sm text-muted">Tap a cover to play. The more streams, the hotter a song burns.</p>
        </div>
      </div>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search a song or a Hearth"
        aria-label="Search a song or a Hearth"
        className="mb-8 min-h-11 w-full rounded-md border border-border bg-background px-3 py-2 text-base sm:text-sm"
      />

      {term ? (
        <section aria-label="Search results">
          <p role="status" className="mb-3 text-sm text-muted">
            {found.length === 0 ? "No songs match that. Try another name." : `${found.length} ${found.length === 1 ? "song" : "songs"}`}
          </p>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-5">
            {found.map((s) => <li key={s.id} className="min-w-0">{card(s, found)}</li>)}
          </ul>
        </section>
      ) : (
        <>
          {top.length > 0 ? <Shelf title="Burning hottest today" note="The signal from the SONGCHAINN Torch: the most streams in the last seven days.">{row(top)}</Shelf> : null}
          <Shelf title="Spark signals" note="Hearths lit by the SONGCHAINN Torch.">
            {artists.map((a) => (
              <li key={a.href} className="w-28 shrink-0 snap-start sm:w-32">
                <Link href={a.href} className="group block text-center">
                  <Avatar name={a.name} image={a.image} className="aspect-square h-auto w-full !rounded-full text-2xl" />
                  <span className="mt-2 block truncate text-sm font-medium group-hover:text-accent">{a.name}</span>
                  <SparkCount n={a.plays} className="text-sm" />
                </Link>
              </li>
            ))}
          </Shelf>
          {own.map((a) => <Shelf key={a.href} title={a.name} href={a.href}>{row(a.songs)}</Shelf>)}
          {shared.length > 0 ? <Shelf title="More songs">{row(shared)}</Shelf> : null}
          {hearths.length > 0 ? (
            <Shelf title="Music Hearths">
              {hearths.map((h) => (
                <li key={h.id} className="w-44 shrink-0 snap-start">
                  <Link href={`/c/${h.slug}`} className="glass glass-hover flex h-full items-center gap-3 p-3">
                    <Avatar name={h.name} image={h.image} className="h-10 w-10 text-sm" />
                    <span className="line-clamp-2 min-w-0 text-sm font-medium">{h.name}</span>
                  </Link>
                </li>
              ))}
            </Shelf>
          ) : null}
        </>
      )}
    </main>

      {/* Outside <main>: main carries a transform (page fade-in), which would pin this to the
          end of the page instead of the screen. */}
      {now ? (
        <section aria-label="Player" className="listen-player fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background px-4 pb-3 pt-2">
          <div className="mx-auto max-w-5xl">
            <div className="flex items-center justify-between gap-3">
              <a href={now.pageUrl} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-sm hover:text-accent">
                {now.title} <span className="text-muted">by {now.artist}</span>
              </a>
              <div className="flex shrink-0 items-center gap-2">
                <SparkCount key={`count-${now.id}`} n={now.plays} className="text-base" />
                <BackButton key={now.id} songId={now.id} title={now.title} />
                <button type="button" onClick={close} aria-label="Close the player" className="grid h-9 w-9 place-items-center rounded-full border border-border text-muted hover:text-foreground">&times;</button>
              </div>
            </div>
            {ownAudio ? (
              <div className="mt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => now.audioUrl && player.toggle(now.id, now.audioUrl)}
                  aria-label={player.paused ? `Play ${now.title}` : `Pause ${now.title}`}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent text-black"
                >
                  {player.paused ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <SongProgress player={player} title={now.title} />
                  <div className="mt-1 flex justify-end">
                    <QueueControls shuffle={shuffle} onShuffle={setShuffle} onNext={hasNext ? next : undefined} onPrev={hasPrev ? previous : undefined} repeat={repeat} onRepeat={setRepeat} />
                  </div>
                  {player.error ? (
                    <p className="mt-1 text-[11px] text-muted">
                      This song would not load here. <a href={now.pageUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Play it on SONGCHAINN</a>
                    </p>
                  ) : null}
                </div>
              </div>
            ) : (
            <iframe
              key={now.id}
              src={`${now.embedUrl}?autoplay=1`}
              title={`${now.title} by ${now.artist}`}
              height={122}
              className="mt-2 block w-full rounded-lg"
              sandbox={SANDBOX}
              allow="autoplay; encrypted-media"
              referrerPolicy="strict-origin-when-cross-origin"
            />
            )}
          </div>
        </section>
      ) : null}
    </>
  );
}
