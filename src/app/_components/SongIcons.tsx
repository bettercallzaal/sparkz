"use client";

import { useState } from "react";

// The player's icons, drawn once for the card (SongBar.tsx) and the full player (SongSheet.tsx).

const line = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const DRAWN = {
  play: <path fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />,
  pause: (
    <g fill="currentColor">
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </g>
  ),
  next: (
    <g fill="currentColor">
      <path d="M5 5.6v12.8a1 1 0 0 0 1.55.83L16 13v5.5a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-13a1 1 0 0 0-1-1h-1a1 1 0 0 0-1 1V11L6.55 4.77A1 1 0 0 0 5 5.6Z" />
    </g>
  ),
  previous: (
    <g fill="currentColor">
      <path d="M19 5.6v12.8a1 1 0 0 1-1.55.83L8 13v5.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1V11l9.45-6.23A1 1 0 0 1 19 5.6Z" />
    </g>
  ),
  shuffle: <path {...line} d="M3 7h3.5c1.6 0 3 .8 3.9 2.1l3.2 4.8c.9 1.300 2.300 2.100 3.900 2.100H21M18 13l3 3-3 3M3 17h3.500c1.200 0 2.300-.5 3.100-1.300M14 8.300c.8-.8 1.900-1.300 3.100-1.300H21M18 4l3 3-3 3" />,
  repeat: <path {...line} d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4" />,
  down: <path {...line} d="m5 9 7 7 7-7" />,
  close: <path {...line} d="M6 6l12 12M18 6 6 18" />,
  share: <path {...line} d="M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />,
  download: <path {...line} d="M12 3v12M8 11l4 4 4-4M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />,
  check: <path {...line} d="m5 12.5 4.5 4.5L19 7.5" />,
  note: <path {...line} d="M9 18V5l11-2v13M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0ZM20 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0Z" />,
};

export default function SongIcon({ name, size = 24 }: { name: keyof typeof DRAWN; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {DRAWN[name]}
    </svg>
  );
}

/**
 * A song's cover. A note stands in until the whole picture is here, then it fades in: covers
 * are big files, and on a slow phone they would otherwise fill in line by line.
 */
export function SongCover({ src, className = "" }: { src: string | null; className?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <span className={`song-cover ${className}`}>
      <SongIcon name="note" size={28} />
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- covers come from many hosts, like every cover on Sparkz
        <img
          ref={(el) => {
            // Already in the browser's cache: there may be no load event to wait for.
            if (el?.complete && el.naturalWidth > 0) setShown(true);
          }}
          src={src}
          alt=""
          draggable={false}
          onLoad={() => setShown(true)}
          data-shown={shown}
        />
      ) : null}
    </span>
  );
}
