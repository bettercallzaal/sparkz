"use client";

import { useEffect, useRef, useState } from "react";

export type ReelEntry = { id: string; title: string; by: string; video: string | null; idea: string | null };

// The open bounty on a Hearth: the entries play one after another, with the pot, the time
// left and the way in on top. Nothing loads until the reel is on screen, and only the entry
// playing and its neighbours load at all. Entrants host their own videos, so any of them can
// be gone: then the entry's own words stand in its place.
export default function BountyReel({
  title, pot, when, url, brief, rules, count, canEnter, entries,
}: {
  title: string; pot: string; when: string; url: string; brief: string; rules: string[]; count: string;
  canEnter: boolean; entries: ReelEntry[];
}) {
  const [at, setAt] = useState(0);
  const [seen, setSeen] = useState(false);
  const [live, setLive] = useState(false);
  const [calm, setCalm] = useState(true);
  const [sound, setSound] = useState(false);
  const [gone, setGone] = useState<string[]>([]);
  const stage = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const dialog = useRef<HTMLDialogElement>(null);
  const touch = useRef(0);
  const n = entries.length;
  const now = entries[at];
  const plays = Boolean(now?.video && !gone.includes(now.id));
  const go = (i: number) => setAt(((i % n) + n) % n);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      setLive(e.isIntersecting);
      if (e.isIntersecting) {
        setSeen(true);
        setCalm(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      }
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (bar.current) bar.current.style.width = "0%";
    videos.current.forEach((v, id) => {
      if (id !== now?.id || !live) v.pause();
    });
    if (!now || !live) return;
    const v = videos.current.get(now.id);
    if (v && plays) {
      v.currentTime = 0;
      if (!calm) v.play().catch(() => {});
      return;
    }
    if (calm || n < 2) return;
    const t = setTimeout(() => setAt((i) => (i + 1) % n), 6000);
    return () => clearTimeout(t);
  }, [now, live, plays, calm, n]);

  function tap(i: number) {
    if (i !== at) return go(i);
    const v = videos.current.get(entries[i].id);
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  }

  return (
    <section className="reel" ref={stage} aria-label={title}>
      <div className="reel-words">
        <p className="reel-pot">{pot}<small>ETH</small></p>
        <p className="reel-when">{[when, count].filter(Boolean).join(". ")}{when || count ? "." : ""}</p>
        <h2>{title}</h2>
        {now && (
          <p className="reel-now" aria-live="off">{now.title}{now.by && <span>{now.by}</span>}</p>
        )}
        <div className="reel-row">
          <a className="reel-go" href={url} target="_blank" rel="noreferrer">{canEnter ? "Enter on poidh.xyz" : "See it on poidh.xyz"}</a>
          {(rules.length > 0 || brief) && (
            <button type="button" className="reel-rules" onClick={() => dialog.current?.showModal()}>The rules</button>
          )}
        </div>
        <p className="reel-fine">poidh&apos;s bounty program holds the pot, not Sparkz.</p>
      </div>

      {n > 0 && (
        <div
          className="reel-fan"
          onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            const d = e.changedTouches[0].clientX - touch.current;
            if (Math.abs(d) > 45) go(at + (d < 0 ? 1 : -1));
          }}
        >
          {entries.map((e, i) => {
            let o = (i - at + n) % n;
            if (o > n / 2) o -= n;
            const near = Math.abs(o) <= 1;
            const show = seen && near && e.video && !gone.includes(e.id);
            return (
              <button
                type="button"
                key={e.id}
                className="reel-card"
                data-o={Math.max(-2, Math.min(2, o))}
                aria-label={`${o === 0 ? "Play or pause" : "Show"} ${e.title}${e.by ? `, by ${e.by}` : ""}`}
                aria-hidden={near ? undefined : true}
                tabIndex={near ? 0 : -1}
                onClick={() => tap(i)}
              >
                <span className="reel-idea"><span>{e.idea ?? e.title}</span></span>
                {show && (
                  <video
                    ref={(v) => { if (v) videos.current.set(e.id, v); else videos.current.delete(e.id); }}
                    src={`${e.video}#t=0.1`}
                    muted={!sound || o !== 0}
                    playsInline
                    preload={o === 0 ? "auto" : "metadata"}
                    onEnded={() => (n > 1 ? go(i + 1) : undefined)}
                    onError={() => setGone((g) => (g.includes(e.id) ? g : [...g, e.id]))}
                    onTimeUpdate={(ev) => {
                      const v = ev.currentTarget;
                      if (o === 0 && bar.current && v.duration) bar.current.style.width = `${(v.currentTime / v.duration) * 100}%`;
                    }}
                  />
                )}
                <span className="reel-label">{e.title}{e.by && <span>{e.by}</span>}</span>
              </button>
            );
          })}
        </div>
      )}

      {n > 0 && (
        <div className="reel-bars">
          {entries.map((e, i) => (
            <button type="button" key={e.id} aria-label={`Entry ${i + 1}, ${e.title}`} aria-current={i === at} data-done={i < at} onClick={() => go(i)}>
              <i><b key={i === at ? "on" : "off"} ref={i === at ? bar : undefined} /></i>
            </button>
          ))}
        </div>
      )}
      {plays && (
        <button type="button" className="reel-sound" aria-pressed={sound} onClick={() => setSound((s) => !s)}>{sound ? "Sound off" : "Sound on"}</button>
      )}

      <dialog ref={dialog} className="reel-dialog" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div>
          <h3>The rules</h3>
          {brief && <p>{brief}</p>}
          {rules.length > 0 && <ol>{rules.map((r) => <li key={r}>{r}</li>)}</ol>}
          <button type="button" onClick={() => dialog.current?.close()}>Got it</button>
        </div>
      </dialog>
    </section>
  );
}
