"use client";

import { useEffect, useRef, useState } from "react";
import Flame from "./Flame";
import { sparkHeat } from "@/lib/spark-heat";

// A stream is a spark (IMan, 14 Dec 2026: "in the streams bro thats a spark ... let it glow").
// The count burns instead of sitting in grey: it counts up once when it comes into view, and
// the more sparks a song has, the hotter it glows (lib/spark-heat.ts). Embers are CSS that
// moves only transform and opacity, and they run only while the song is on screen.

/** True while the element is on screen. */
export function useOnScreen<T extends Element>() {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setOn(entry.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, on] as const;
}

const COUNT_MS = 900;
const format = (n: number) => n.toLocaleString("en-US");

export default function SparkCount({ n, className = "" }: { n: number; className?: string }) {
  const [ref, on] = useOnScreen<HTMLSpanElement>();
  const number = useRef<HTMLSpanElement>(null);
  const counted = useRef(false);

  // Written straight to the node, so a screen full of songs does not re-render on each frame.
  // The server already sent the real number: no script, or reduced motion, shows just that.
  useEffect(() => {
    const el = number.current;
    if (!on || counted.current || !el) return;
    counted.current = true;
    if (n < 10 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(t) {
      const p = Math.min(1, Math.max(0, (t - start) / COUNT_MS));
      el.textContent = format(Math.round(n * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(frame);
      el.textContent = format(n);
    };
  }, [on, n]);

  return (
    <span ref={ref} className={`spark-count inline-flex items-center gap-1 whitespace-nowrap ${className}`} data-heat={sparkHeat(n)} data-live={on}>
      <Flame className="spark-count-flame h-[1.15em] w-[1.15em] shrink-0" />
      <span className="sr-only">{format(n)} {n === 1 ? "spark" : "sparks"}</span>
      <span aria-hidden ref={number} className="stat-num spark-count-n font-bold">{format(n)}</span>
      <span aria-hidden className="text-[0.7em] font-medium text-accent">{n === 1 ? "spark" : "sparks"}</span>
    </span>
  );
}

/** Sparks flying up off a song. More of them, the hotter it burns. Fills its positioned parent. */
export function Embers({ n, live, burst = false }: { n: number; live: boolean; burst?: boolean }) {
  const many = burst ? 14 : [0, 5, 8, 11][sparkHeat(n)];
  if (many === 0) return null;
  return (
    <span aria-hidden className="embers" data-live={live}>
      {Array.from({ length: many }, (_, i) => (
        <i
          key={i}
          style={{
            // Seeded by the count, so each song throws its own sparks and the server agrees.
            left: `${(i * 37 + n * 7) % 96}%`,
            animationDelay: `${-(((i * 73 + n * 13) % 340) / 100)}s`,
            animationDuration: `${2 + ((i * 5 + n) % 9) * 0.2}s`,
          }}
        />
      ))}
    </span>
  );
}
