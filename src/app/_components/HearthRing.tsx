"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import Flame from "./Flame";

// The top of Home: the people and projects of The ZAO, sitting round one fire. The circle
// turns by itself, can be dragged, stops under the pointer, and brings a picture to the front
// when it gets keyboard focus. The places are worked out on the server too, so the first
// paint already has everybody in their seat.

export interface Seat {
  slug: string;
  name: string;
  /** Null shows the flame, until the Hearth has a picture. */
  image: string | null;
}

const FULL = Math.PI * 2;
/** Seconds for one whole turn. */
const TURN = 80;

/** Where seat `i` of `n` is: x from -1 (left) to 1 (right), z from -1 (far) to 1 (near). */
function place(i: number, n: number, turn: number): { x: number; z: number } {
  const a = (i / n) * FULL + turn;
  return { x: Math.sin(a), z: Math.cos(a) };
}

function seatStyle(i: number, n: number, turn: number): CSSProperties {
  const { x, z } = place(i, n, turn);
  return { "--x": x.toFixed(4), "--z": z.toFixed(4), zIndex: Math.round(100 + z * 50) } as CSSProperties;
}

interface Spark { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number }

function dot(inner: string, outer: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fill.addColorStop(0, inner);
    fill.addColorStop(1, outer);
    g.fillStyle = fill;
    g.fillRect(0, 0, 64, 64);
  }
  return c;
}

/** Draws the fire. Returns a function that moves it on by `dt` seconds. */
function makeFire(canvas: HTMLCanvasElement): (dt: number) => void {
  const g = canvas.getContext("2d");
  if (!g) return () => {};
  const { width: w, height: h } = canvas;
  const hot = dot("rgba(255,208,100,0.5)", "rgba(255,150,30,0)");
  const warm = dot("rgba(255,120,24,0.46)", "rgba(230,60,5,0)");
  const all: Spark[] = [];
  const light = (): Spark => {
    const x = (Math.random() + Math.random() + Math.random() - 1.5) * w * 0.24;
    return { x: w / 2 + x, y: h * 0.76, vx: -x * 0.55, vy: -h * (0.36 + Math.random() * 0.42), age: 0, life: 0.7 + Math.random() * 0.75, size: w * (0.12 + Math.random() * 0.12) };
  };
  let owed = 0;
  return (dt) => {
    owed += dt * 95;
    while (owed >= 1) {
      owed -= 1;
      if (all.length < 110) all.push(light());
    }
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = "lighter";
    for (let k = all.length - 1; k >= 0; k--) {
      const s = all[k];
      s.age += dt;
      const t = s.age / s.life;
      if (t >= 1) {
        all.splice(k, 1);
        continue;
      }
      s.x += (s.vx + Math.sin(s.age * 7 + s.size) * w * 0.07) * dt;
      s.y += s.vy * dt;
      const size = s.size * (1 - t * 0.78);
      g.globalAlpha = Math.min(1, t * 6) * (1 - t);
      g.drawImage(t < 0.42 ? hot : warm, s.x - size, s.y - size * 1.3, size * 2, size * 2.6);
    }
    g.globalAlpha = 1;
  };
}

/**
 * A seat's picture over a flame, so a seat is never blank while its picture is on the way. The
 * flame goes once the picture is there, and stays when there is none or its host is down.
 * `near`: in the front when the page opens, so it is fetched before the others.
 */
function RingPic({ src, near }: { src: string | null; near: boolean }) {
  const [state, setState] = useState<"waiting" | "here" | "broken">("waiting");
  const look = (el: HTMLImageElement) => setState(el.naturalWidth > 0 ? "here" : "broken");
  return (
    <>
      {state !== "here" && <span className="no-pic pic-out"><Flame /></span>}
      {src && state !== "broken" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          // It can load or fail before React is listening, so look when it is attached too.
          ref={(el) => { if (el?.complete) look(el); }}
          src={src}
          alt=""
          draggable={false}
          fetchPriority={near ? "high" : "low"}
          onLoad={(e) => look(e.currentTarget)}
          onError={() => setState("broken")}
        />
      )}
    </>
  );
}

export default function HearthRing({ seats }: { seats: Seat[] }) {
  const ring = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const turn = useRef(0);
  // The turn a focused picture needs to be at the front; null when nothing is focused.
  const aim = useRef<number | null>(null);
  const held = useRef(false);
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const [still, setStill] = useState(false);
  const n = seats.length;

  // Everything else that drifts on Home stops with the same button (home.css).
  useEffect(() => {
    const root = document.documentElement;
    if (still) root.dataset.still = "1";
    return () => {
      delete root.dataset.still;
    };
  }, [still]);

  useEffect(() => {
    const box = ring.current;
    const ul = list.current;
    const cv = canvas.current;
    if (!box || !ul || !cv) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fire = makeFire(cv);
    // Let it catch first, so it is never seen starting from nothing.
    for (let k = 0; k < 45; k++) fire(1 / 30);

    const seat = () => {
      for (let i = 0; i < ul.children.length; i++) {
        const { x, z } = place(i, n, turn.current);
        const s = (ul.children[i] as HTMLElement).style;
        s.setProperty("--x", x.toFixed(4));
        s.setProperty("--z", z.toFixed(4));
        s.zIndex = String(Math.round(100 + z * 50));
      }
    };
    let frame = 0;
    let last = 0;
    let owed = 0;
    let shown = turn.current;
    const step = (t: number) => {
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
      last = t;
      if (aim.current !== null) {
        const gap = aim.current - turn.current;
        turn.current = calm || Math.abs(gap) < 0.002 ? aim.current : turn.current + gap * Math.min(1, dt * 7);
      } else if (!held.current && !drag.current && !still && !calm) {
        turn.current -= (dt * FULL) / TURN;
      }
      if (shown !== turn.current) {
        shown = turn.current;
        seat();
      }
      owed += dt;
      if (!still && !calm && owed >= 1 / 32) {
        fire(owed);
        owed = 0;
      }
      frame = requestAnimationFrame(step);
    };
    const io = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      last = 0;
      if (entry.isIntersecting) frame = requestAnimationFrame(step);
    });
    io.observe(box);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [n, still]);

  const bringToFront = (i: number) => {
    const want = -(i / n) * FULL;
    aim.current = want + Math.round((turn.current - want) / FULL) * FULL;
  };

  return (
    <div
      ref={ring}
      className="fire-ring"
      onPointerEnter={(e) => { if (e.pointerType === "mouse") held.current = true; }}
      onPointerLeave={() => { held.current = false; drag.current = null; }}
      onPointerDown={(e) => { aim.current = null; drag.current = { x: e.clientX, from: turn.current, moved: false }; }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const by = e.clientX - d.x;
        if (Math.abs(by) > 6) d.moved = true;
        if (d.moved) turn.current = d.from + by / (e.currentTarget.clientWidth * 0.42);
      }}
      onPointerUp={() => { if (!drag.current?.moved) drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      onClickCapture={(e) => {
        // A drag that ends on a picture is not a tap on it.
        if (drag.current?.moved) e.preventDefault();
        drag.current = null;
      }}
    >
      <span className="ring-floor" aria-hidden />
      <canvas ref={canvas} width={300} height={340} className="ring-fire" aria-hidden />
      <ul ref={list} aria-label="People and projects with a Hearth">
        {seats.map((s, i) => (
          <li key={s.slug} style={seatStyle(i, n, 0)}>
            <Link
              href={`/c/${s.slug}`}
              draggable={false}
              onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) bringToFront(i); }}
              onBlur={() => { aim.current = null; }}
            >
              <RingPic src={s.image} near={place(i, n, 0).z > 0.5} />
              <b>{s.name}</b>
            </Link>
          </li>
        ))}
      </ul>
      <button type="button" className="ring-stop" aria-pressed={still} aria-label="Stop the movement" onClick={() => setStill((v) => !v)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          {still ? <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /> : <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />}
        </svg>
      </button>
    </div>
  );
}
