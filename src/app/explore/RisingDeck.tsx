"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Flame from "@/app/_components/Flame";
import SafePic from "@/app/_components/SafePic";
import { smallPicture } from "@/lib/small-picture";
import type { DirectoryItem } from "@/lib/directory";

// The Hearths with the most new backers this week, as a hand of big pictures. The next one
// comes to the front by itself every few seconds, and waits while somebody points at it, is
// on it with the keyboard, asked for less motion or pressed the stop button.
const EVERY_MS = 3800;

export default function RisingDeck({ items, rising }: { items: DirectoryItem[]; rising: boolean }) {
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const [still, setStill] = useState(false);
  const n = items.length;

  useEffect(() => {
    if (n < 2 || held || still || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => {
      if (!document.hidden) setAt((v) => (v + 1) % n);
    }, EVERY_MS);
    return () => clearInterval(t);
  }, [n, held, still]);

  const front = items[at % Math.max(1, n)];
  if (n === 0) return null;
  return (
    <section className="deck" aria-labelledby="deck-heading">
      <h2 id="deck-heading">{rising ? "Rising this week" : "Most backed"}</h2>
      <ul
        onPointerEnter={(e) => { if (e.pointerType === "mouse") setHeld(true); }}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        {items.map((c, i) => {
          const back = (i - at + n) % n;
          const image = smallPicture(c.image);
          return (
            <li key={c.id} data-back={back === n - 1 && n > 3 ? "gone" : Math.min(back, 3)} style={{ zIndex: n - back }}>
              <Link href={`/c/${c.slug}`} onFocus={() => setAt(i)}>
                {image ? (
                  <SafePic src={image}><span className="wall-flame"><Flame /></span></SafePic>
                ) : (
                  <span className="wall-flame"><Flame /></span>
                )}
                <span className="sr-only">{c.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {front && (
        <p className="deck-words" key={front.id} aria-hidden>
          <b>{front.name}</b>
          <small>{rising ? `${front.newThisWeek} new this week` : `${front.backers} ${front.backers === 1 ? "backer" : "backers"}`}</small>
        </p>
      )}
      {n > 1 && (
        <button type="button" className="deck-stop" aria-pressed={still} aria-label="Stop the movement" onClick={() => setStill((v) => !v)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            {still ? <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /> : <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />}
          </svg>
        </button>
      )}
    </section>
  );
}
