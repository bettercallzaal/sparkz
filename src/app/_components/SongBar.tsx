"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { playedPercent } from "@/lib/player-sheet";
import SongIcon, { SongCover } from "./SongIcons";
import SongSheet from "./SongSheet";
import { useSongPlayer } from "./SongPlayer";
import "./player.css";

// The song that is on, on a card at the bottom of every page. Tap it and the full player
// slides up (SongSheet.tsx), which holds everything else: the time line, Previous, Shuffle,
// Repeat, Back, Share, Volume and Stop. Stop ends the music; nothing else does, apart from
// Pause or opening another player. Paused, the card swaps Next for a close button.
export default function SongBar() {
  const { player, song, next } = useSongPlayer();
  const pathname = usePathname();
  // The page the player was opened on, so going anywhere else closes it.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  if (!song?.audioUrl) return null;
  const src = song.audioUrl;
  const loading = !player.paused && player.time === 0 && !player.error;
  return (
    <>
      {/* Room at the end of the page, so the card never covers the footer. */}
      <div aria-hidden className="h-24 shrink-0" />
      <section aria-label="Player" className="song-mini">
        <div className="flex items-center gap-1 p-1.5 pr-1">
          <button
            type="button"
            onClick={() => setOpenedOn(pathname)}
            aria-haspopup="dialog"
            aria-controls="song-sheet"
            aria-label={`Open the player: ${song.title} by ${song.artist}`}
            className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg text-left"
          >
            <SongCover key={song.id} src={song.artwork} className="h-12 w-12 shrink-0 rounded-lg" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{song.title}</span>
              <span className="block truncate text-xs text-muted">{player.error ? "This song would not load." : song.artist}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => player.toggle(song.id, src)}
            aria-label={player.paused ? `Play ${song.title}` : `Pause ${song.title}`}
            data-loading={loading}
            className="song-btn"
          >
            <SongIcon name={player.paused ? "play" : "pause"} size={26} />
          </button>
          {player.paused ? (
            <button type="button" onClick={player.stop} aria-label="Stop and close the player" className="song-btn text-muted">
              <SongIcon name="close" size={22} />
            </button>
          ) : (
            <button type="button" onClick={next} aria-label="Next song" className="song-btn">
              <SongIcon name="next" size={24} />
            </button>
          )}
        </div>
        <div aria-hidden className="song-mini-line">
          <i style={{ width: `${playedPercent(player.time, player.duration)}%` }} />
        </div>
      </section>
      <SongSheet song={song} open={openedOn === pathname} onClose={() => setOpenedOn(null)} />
    </>
  );
}
