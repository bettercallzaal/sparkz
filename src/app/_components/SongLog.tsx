"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { currentBackerIds } from "@/lib/auth-session-client";
import { browserStore, EMPTY_LOG, onLogChange, parseLog, rawLog, saveLog } from "@/lib/song-log";

const when = (at: number) => new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const SHOWN = 20;

// The songs this person heard, on the Me page (lib/song-log.ts). Off until they switch it on.
export default function SongLog() {
  const [who, setWho] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    void currentBackerIds().then((ids) => {
      if (alive) setWho(ids?.[0] ?? null);
    });
    return () => {
      alive = false;
    };
  }, []);
  const raw = useSyncExternalStore(onLogChange, () => (who ? rawLog(browserStore(), who) : null), () => null);
  const log = raw ? parseLog(raw) : EMPTY_LOG;
  if (!who) return null;

  const save = (next: typeof log) => setFailed(!saveLog(browserStore(), who, next));
  const count = log.songs.length;
  return (
    <section>
      <h2>Songs you listened to</h2>
      <p>Kept in this browser only. Sparkz never gets the list.</p>
      <ul className="set-list">
        <li>
          <span className="min-w-0 flex-1 font-medium">Keep a log of my songs</span>
          <button type="button" role="switch" aria-checked={log.on} aria-label="Keep a log of my songs" onClick={() => save({ ...log, on: !log.on })} className="set-toggle" />
        </li>
      </ul>
      {failed && <p role="alert" className="text-red-400">This browser would not save it. Try again outside a private window.</p>}
      {log.on && count === 0 && <p className="text-muted">Nothing yet. A song shows here after 30 seconds of listening.</p>}
      {count > 0 && (
        <>
          <ol className="set-list" aria-label="Songs you listened to, newest first">
            {log.songs.slice(0, all ? count : SHOWN).map((s, i) => (
              <li key={`${s.at}-${i}`} className="py-2">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <Link href={s.href} className="block font-medium hover:underline">{s.title}</Link>
                  <span className="block text-[15px] text-muted">{s.artist}</span>
                </span>
                <span className="shrink-0 text-[15px] text-muted">{when(s.at)}</span>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap gap-x-6">
            {count > SHOWN && !all && <button type="button" onClick={() => setAll(true)} className="min-h-11 text-accent">Show all {count}</button>}
            {asking ? (
              <>
                <button type="button" onClick={() => { save({ ...log, songs: [] }); setAsking(false); }} className="min-h-11 text-red-400">Yes, clear them</button>
                <button type="button" onClick={() => setAsking(false)} className="min-h-11 text-muted">Keep them</button>
              </>
            ) : (
              <button type="button" onClick={() => setAsking(true)} className="min-h-11 text-muted">Clear the log</button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
