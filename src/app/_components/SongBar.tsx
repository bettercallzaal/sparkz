"use client";

import { BackButton, QueueControls, SongProgress } from "./SongchainnSongs";
import SparkCount from "./SparkCount";
import { useSongPlayer } from "./SongPlayer";

// The player, held at the bottom of every page while a song is on. Stop ends the music; nothing
// else does, apart from Pause or opening another player.
export default function SongBar() {
  const { player, song, next, previous, shuffle, setShuffle, repeatOne, setRepeatOne } = useSongPlayer();
  if (!song?.audioUrl) return null;
  const src = song.audioUrl;
  return (
    <>
      {/* Room at the end of the page, so the bar never covers the footer. */}
      <div aria-hidden className="h-40 shrink-0" />
      <section aria-label="Player" className="listen-player fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background px-4 pb-3 pt-2">
        <div className="mx-auto max-w-5xl">
          <div className="flex items-center justify-between gap-3">
            <a href={song.pageUrl} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-sm hover:text-accent">
              {song.title} <span className="text-muted">by {song.artist}</span>
            </a>
            <div className="flex shrink-0 items-center gap-2">
              <SparkCount key={`count-${song.id}`} n={song.plays} className="text-base" />
              <BackButton key={song.id} songId={song.id} title={song.title} />
              <button type="button" onClick={player.stop} className="inline-flex min-h-9 items-center rounded-full border border-border px-3 text-xs font-medium text-muted hover:border-accent hover:text-foreground">
                Stop
              </button>
            </div>
          </div>
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={() => player.toggle(song.id, src)}
              aria-label={player.paused ? `Play ${song.title}` : `Pause ${song.title}`}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent text-black"
            >
              {player.paused ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
              )}
            </button>
            <div className="min-w-0 flex-1">
              <SongProgress player={player} title={song.title} />
              <div className="mt-1 flex justify-end">
                <QueueControls shuffle={shuffle} onShuffle={setShuffle} onNext={next} onPrev={previous} repeatOne={repeatOne} onRepeatOne={setRepeatOne} />
              </div>
              {player.error ? (
                <p className="mt-1 text-[11px] text-muted">
                  This song would not load here. <a href={song.pageUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Play it on SONGCHAINN</a>
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
