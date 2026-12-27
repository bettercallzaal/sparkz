"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { ActivityResponse, ActivityEvent } from "@/app/api/activity/route";
import { timeAgo as ago } from "@/lib/time-ago";

const DOT: Record<ActivityEvent["kind"], string> = {
  spark: "bg-accent",
  boost: "bg-accent-3",
  receipt: "bg-accent-2",
};

// Three rows, 44px each: the height the box below reserves.
const ROWS = 3;

const eventKey = (e: ActivityEvent) => `${e.kind}:${e.slug}:${e.at}`;

export default function ActivityStrip() {
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [failed, setFailed] = useState(false);
  // Rows that arrived since the last poll slide in once; the first load shows still.
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!data) return;
    const keys = data.events.map(eventKey);
    if (seen.current) setFresh(new Set(keys.filter((k) => !seen.current!.has(k))));
    seen.current = new Set(keys);
  }, [data]);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/activity")
        .then((r) => r.json())
        .then((j) => {
          if (!alive) return;
          if (j.ok && j.data) setData(j.data);
          else setFailed(true);
        })
        .catch(() => {
          if (alive) setFailed(true);
        });
    load();
    // Poll only while the tab is visible, once a minute: each /api/activity
    // call is server CPU on the Vercel Hobby cap. Coming back to the tab
    // refreshes at once, so the strip is never stale when someone looks.
    const tick = () => {
      if (!document.hidden) load();
    };
    const t = setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  // The box is the same height while loading, when empty and when full, so nothing below it
  // moves. The feed API still emits receipt rows until it is retired; they are not shown.
  const events = data?.events.filter((e) => e.kind !== "receipt").slice(0, ROWS) ?? [];
  const note = data ? "Nothing new yet." : failed ? "The feed could not load." : "Loading the latest...";

  return (
    <div className="glass p-4">
      <div className="flex h-9 items-center gap-6 border-b border-border pb-2">
        {data && (
          <>
            <Stat n={data.stats.sparks} label="sparks" />
            <Stat n={data.stats.backers} label="backers" />
          </>
        )}
      </div>

      <div className="mt-2 h-[132px]">
        {events.length === 0 ? (
          <p className="flex h-11 items-center text-sm text-muted">{note}</p>
        ) : (
          <ul>
            {events.map((e, i) => (
              <li key={`${e.slug}-${e.at}-${i}`} className={fresh.has(eventKey(e)) ? "feed-in" : ""}>
                <Link
                  href={`/c/${e.slug}`}
                  className="flex h-11 items-center gap-2.5 text-sm text-muted hover:text-foreground"
                >
                  <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[e.kind]}`} />
                  <span className="min-w-0 flex-1 truncate">{e.label}</span>{" "}
                  <span className="shrink-0 text-xs">{ago(e.at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  // When the number goes up between polls it pops once, so a new backer is felt, not just counted.
  const prev = useRef(n);
  const [pop, setPop] = useState(false);
  useEffect(() => {
    if (n > prev.current) {
      setPop(true);
      const t = setTimeout(() => setPop(false), 600);
      prev.current = n;
      return () => clearTimeout(t);
    }
    prev.current = n;
  }, [n]);
  return (
    <span className="flex items-baseline gap-1.5">
      <span className={`spark-text stat-num inline-block text-2xl font-bold ${pop ? "flame-pop" : ""}`}>{n}</span>{" "}
      <span className="text-xs uppercase tracking-wide text-muted">{label}</span>
    </span>
  );
}
