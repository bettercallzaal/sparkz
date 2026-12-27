"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { ActivityResponse, ActivityEvent } from "@/app/api/activity/route";
import { timeAgo as ago } from "@/lib/time-ago";
import Flame from "./Flame";
import SafePic from "./SafePic";

// Rows of 94px: six beside the projects, the first three on a phone. .now-list in home.css
// reserves that height and hides the rest.
const ROWS = 6;

const eventKey = (e: ActivityEvent) => `${e.kind}:${e.slug}:${e.at}`;

/** `pictures` is each Hearth's picture by slug; one without a picture shows the flame.
 * `projects`: how many projects are listed. */
export default function ActivityStrip({ pictures, projects }: { pictures: Record<string, string>; projects: number }) {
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
    <div className="now">
      <div className="now-count">
        {data && (
          <>
            {/* The same number Explore lists. The feed's own count adds SONGCHAINN's musicians. */}
            {projects > 0 && <Stat n={projects} label={projects === 1 ? "project" : "projects"} />}{" "}
            {/* The feed counts the backers in its latest 20 backings, not everybody ever. */}
            <Stat n={data.stats.backers} label="backers lately" />
          </>
        )}
      </div>

      <div className="now-list">
        {events.length === 0 ? (
          <p className="text-muted">{note}</p>
        ) : (
          <ul>
            {events.map((e, i) => (
              <li key={`${e.slug}-${e.at}-${i}`} className={fresh.has(eventKey(e)) ? "feed-in" : ""}>
                <Link href={`/c/${e.slug}`}>
                  <span aria-hidden>
                    {pictures[e.slug] ? (
                      <SafePic src={pictures[e.slug]}><span className="no-pic"><Flame /></span></SafePic>
                    ) : (
                      <span className="no-pic">
                        <Flame />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0">
                    <b>{e.label.charAt(0).toUpperCase() + e.label.slice(1)}</b>{" "}
                    <small>{ago(e.at)}</small>
                  </span>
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
    <span>
      <span className={`spark-text stat-num ${pop ? "flame-pop" : ""}`}>{n}</span>{" "}
      <small>{label}</small>
    </span>
  );
}
