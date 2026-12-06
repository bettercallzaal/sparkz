"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { ActivityResponse, ActivityEvent } from "@/app/api/activity/route";
import FollowButton from "./FollowButton";

const DOT: Record<ActivityEvent["kind"], string> = {
  spark: "bg-accent",
  boost: "bg-accent-3",
  receipt: "bg-accent-2",
};

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

const eventKey = (e: ActivityEvent) => `${e.kind}:${e.slug}:${e.at}`;

export default function ActivityStrip() {
  const [data, setData] = useState<ActivityResponse | null>(null);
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
          if (alive && j.ok) setData(j.data);
        })
        .catch(() => {});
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

  if (!data || data.events.length === 0) return null;
  const { stats } = data;
  // The feed API still emits receipt rows until it is retired; they are not shown.
  const events = data.events.filter((e) => e.kind !== "receipt");
  if (events.length === 0) return null;

  return (
    <section className="py-8">
      <div className="glass p-5">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-border pb-4">
          <Stat n={stats.sparks} label="sparks" />
          <Stat n={stats.backers} label="backers" />
          <span className="ml-auto flex items-center gap-1.5 text-xs text-muted">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-green-500" />
            live - value, not price
          </span>
        </div>

        <ul className="mt-3 space-y-2">
          {events.map((e, i) => (
            <li
              key={`${e.slug}-${e.at}-${i}`}
              className={`flex items-center gap-2 ${fresh.has(eventKey(e)) ? "feed-in" : ""}`}
            >
              <Link
                href={`/c/${e.slug}`}
                className="flex items-center gap-2.5 text-sm text-muted hover:text-foreground"
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[e.kind]}`} />
                <span className="min-w-0 flex-1 truncate">{e.label}</span>
                <span className="shrink-0 text-xs text-muted opacity-70">{ago(e.at)}</span>
              </Link>
              {e.kind === "spark" && e.actorFid != null && <FollowButton fid={e.actorFid} />}
            </li>
          ))}
        </ul>
      </div>
    </section>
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
      <span className={`spark-text stat-num inline-block text-2xl font-bold ${pop ? "flame-pop" : ""}`}>{n}</span>
      <span className="text-xs uppercase tracking-wide text-muted">{label}</span>
    </span>
  );
}
