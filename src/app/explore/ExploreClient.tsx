"use client";

import { hearthStatusLabel } from "@/lib/hearth-status";
import { useMemo, useState } from "react";
import Link from "next/link";
import Flame from "@/app/_components/Flame";
import SafePic from "@/app/_components/SafePic";
import RisingDeck from "./RisingDeck";
import { smallPicture } from "@/lib/small-picture";
import type { DirectoryItem } from "@/lib/directory";
import { isMusicOnlyFilterEmpty } from "@/lib/explore-empty-state";
import { wallSizes } from "@/lib/wall-sizes";
import "./explore.css";

type SortKey = "momentum" | "new" | "backers" | "boosts" | "name";

const TYPES = [
  { key: "culture", label: "Culture" },
  { key: "creator", label: "Creators" },
  { key: "oss", label: "Open source" },
  { key: "meme", label: "Memes" },
];
const STATUSES = ["spark", "tokenized", "dormant"];
const FLAGS = [
  { key: "empire", label: "Treasury" },
  { key: "token", label: "Connected" },
  { key: "farcaster", label: "Farcaster" },
  { key: "agent", label: "Agent" },
  { key: "boosts", label: "Has boosts" },
] as const;

function Word({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className="wall-word">
      {children}
    </button>
  );
}

const people = (n: number) => `${n} ${n === 1 ? "backer" : "backers"}`;

export default function ExploreClient({ items, musicFirst = false }: { items: DirectoryItem[]; musicFirst?: boolean }) {
  const [q, setQ] = useState("");
  const [types, setTypes] = useState<Set<string>>(new Set());
  const [statuses, setStatuses] = useState<Set<string>>(new Set());
  // musicFirst: Listen could not load its songs, so this opens with the Music filter on.
  const [flags, setFlags] = useState<Set<string>>(() => new Set(musicFirst ? ["music"] : []));
  const [sort, setSort] = useState<SortKey>("backers");
  // The kinds are always in view; status and what a Hearth is wired to sit behind one button.
  const [showFilters, setShowFilters] = useState(false);

  const toggle = (set: Set<string>, v: string, setter: (s: Set<string>) => void) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    setter(n);
  };

  const filtered = useMemo(() => {
    let out = items.filter((c) => {
      if (q && !`${c.name} ${c.slug} ${c.bio ?? ""}`.toLowerCase().includes(q.toLowerCase()))
        return false;
      if (types.size && !types.has(c.type)) return false;
      if (statuses.size && !statuses.has(c.status)) return false;
      // Asleep (dormant) Hearths stay out of the default view; the "dormant" chip shows them.
      if (!statuses.size && c.status === "dormant") return false;
      for (const f of flags) {
        if (f === "empire" && !c.empire) return false;
        if (f === "token" && !c.token) return false;
        if (f === "farcaster" && !c.farcaster) return false;
        if (f === "agent" && !c.agent) return false;
        if (f === "boosts" && c.boosts === 0) return false;
        if (f === "music" && !c.music) return false;
      }
      return true;
    });
    out = [...out].sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "new") return b.created_at.localeCompare(a.created_at);
      if (sort === "momentum") return b.newThisWeek - a.newThisWeek;
      return (b[sort] as number) - (a[sort] as number);
    });
    return out;
  }, [items, q, types, statuses, flags, sort]);

  const clearAll = () => {
    setQ("");
    setTypes(new Set());
    setStatuses(new Set());
    setFlags(new Set());
  };
  const anyFilter = Boolean(q || types.size || statuses.size || flags.size);
  const musicOnlyEmpty = isMusicOnlyFilterEmpty({
    music: flags.has("music"),
    query: q,
    types: types.size,
    statuses: statuses.size,
    otherFlags: [...flags].filter((flag) => flag !== "music").length,
  });
  const moreCount = statuses.size + flags.size - (flags.has("music") ? 1 : 0);

  // "Rising": the Hearths with the most new backers this week (the same signal as the
  // Momentum sort). Shown only on the unfiltered view. Pattern credit (design brief
  // F2): a ranked "rising" row for discovery, taking none of the trading.
  const rising = useMemo(
    () =>
      [...items]
        .filter((c) => c.newThisWeek > 0)
        .sort((a, b) => b.newThisWeek - a.newThisWeek)
        .slice(0, 6),
    [items],
  );

  const deck = useMemo(
    () => (rising.length > 0 ? rising : [...items].sort((a, b) => b.backers - a.backers).slice(0, 6)),
    [items, rising],
  );
  const sizes = wallSizes(filtered.length);
  const most = Math.max(1, ...items.map((c) => c.backers));

  return (
    <main className="wallpage" data-filtering={anyFilter ? "" : undefined}>
      <div className="wall-top">
        <div className="min-w-0">
          <h1>Explore Sparkz</h1>
          <p className="wall-lead">Find a project and back it.</p>
          <label className="wall-search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m15.5 15.5 5 5" />
            </svg>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a Hearth" aria-label="Find a Hearth by name or by what it says" />
          </label>
        </div>
        <RisingDeck items={deck} rising={rising.length > 0} />
      </div>

      <div className="wall-bar">
        <div className="wall-kinds" role="group" aria-label="Kind of Hearth">
          <Word on={!anyFilter} onClick={clearAll}>All</Word>
          {TYPES.map((t) => (
            <Word key={t.key} on={types.has(t.key)} onClick={() => toggle(types, t.key, setTypes)}>
              {t.label}
            </Word>
          ))}
          <Word on={flags.has("music")} onClick={() => toggle(flags, "music", setFlags)}>Music</Word>
          <button type="button" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters} className="wall-word">
            More{moreCount > 0 ? ` (${moreCount})` : ""}
          </button>
        </div>
        <div className="wall-end">
          <p className="wall-count">
          <span role="status">{anyFilter ? `${filtered.length} of ${items.length} Hearths` : `${filtered.length} Hearths`}</span>
          {anyFilter && (
            <button type="button" onClick={clearAll}>
              Show all
            </button>
          )}
        </p>
          <label className="wall-sort">
          <span className="sr-only">Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="backers">Most backers</option>
            <option value="momentum">Rising this week</option>
            <option value="boosts">Most boosts</option>
            <option value="new">Newest</option>
            <option value="name">Name</option>
          </select>
          </label>
        </div>
      </div>
      {showFilters && (
        <div className="wall-panel">
          <span>Status</span>
          <div className="wall-kinds" role="group" aria-label="Status">
            {STATUSES.map((s) => (
              <Word key={s} on={statuses.has(s)} onClick={() => toggle(statuses, s, setStatuses)}>
                <span className="capitalize">{hearthStatusLabel(s)}</span>
              </Word>
            ))}
          </div>
          <span>Has</span>
          <div className="wall-kinds" role="group" aria-label="What it has">
            {FLAGS.map((f) => (
              <Word key={f.key} on={flags.has(f.key)} onClick={() => toggle(flags, f.key, setFlags)}>
                {f.label}
              </Word>
            ))}
          </div>
        </div>
      )}

      <ul className="wall">
        {filtered.map((c, i) => {
          const image = smallPicture(c.image);
          return (
            <li key={c.id} data-size={sizes[i]}>
              <Link href={`/c/${c.slug}`}>
                <span className="wall-pic" aria-hidden>
                  {image ? (
                    <SafePic src={image} lazy={i >= 6}><span className="wall-flame"><Flame /></span></SafePic>
                  ) : (
                    <span className="wall-flame">
                      <Flame />
                    </span>
                  )}
                  <span className="wall-heat" style={{ "--heat": c.backers / most } as React.CSSProperties} />
                  {c.newThisWeek > 0 && (
                    <span className="embers" data-live="true">
                      {[18, 37, 55, 72, 88].map((left, k) => (
                        <i key={left} style={{ left: `${left}%`, animationDelay: `${k * 0.6 + (i % 4) * 0.3}s` }} />
                      ))}
                    </span>
                  )}
                </span>
                <span className="wall-words">
                  <b>{c.name}</b>
                  <small>
                    {people(c.backers)}
                    {c.standing && <span>{c.standing}</span>}
                    {c.newThisWeek > 0 && <em>{c.newThisWeek} new this week</em>}
                  </small>
                  {sizes[i] !== "one" && c.bio && <span className="wall-bio">{c.bio}</span>}
                </span>
              </Link>
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="wall-none">
            {musicOnlyEmpty ? (
              <>Music coming soon. <Link href="https://dj.thezao.com" className="text-accent hover:underline">DJ ZAO</Link></>
            ) : anyFilter ? "No Hearth matches that. Try another word, or show all." : "No Hearths yet."}
            {/* The musicians SONGCHAINN opened a Hearth for are not on this wall; Search finds them. */}
            {q.trim() && (
              <> <Link href={`/search?q=${encodeURIComponent(q.trim())}`} className="text-accent hover:underline">Looking for a musician? Search every Hearth.</Link></>
            )}
          </li>
        )}
      </ul>
    </main>
  );
}
