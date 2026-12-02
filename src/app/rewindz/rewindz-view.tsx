"use client";

import { useEffect, useState } from "react";

type Community = { hearths: number; boosts: number; mergedPullRequests: number };
type Card = { title: string; value: number; detail: string };

function CardView({ title, value, detail }: Card) {
  return <article className="rounded-2xl border border-border bg-card p-5">
    <p className="text-sm text-muted">{title}</p>
    <p className="mt-2 text-4xl font-semibold tracking-tight">{value.toLocaleString()}</p>
    <p className="mt-2 text-sm text-muted">{detail}</p>
  </article>;
}

type Personal = { kind: "guest" } | { kind: "error" } | { kind: "cards"; cards: Card[] };
type Loaded = { period: string; community: Community | null; personal: Personal };

function monthLabel(period: string) {
  return new Date(`${period}-01T00:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" });
}

export default function RewindzView() {
  const [period, setPeriod] = useState("2026");
  // State is only set from the fetch callbacks, keyed by the period it belongs to,
  // so a period change shows "loading" until its own answer arrives.
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let active = true;
    const query = `?period=${encodeURIComponent(period)}`;
    const readJson = async (res: Response) => { try { return await res.json(); } catch { return null; } };
    Promise.all([
      fetch(`/api/rewindz${query}`).then(async (res) => (res.ok ? readJson(res) : null)).catch(() => null),
      fetch(`/api/rewindz/me${query}`).then(async (res) => ({ status: res.status, body: await readJson(res) })).catch(() => null),
    ]).then(([publicData, personal]) => {
      if (!active) return;
      const community: Community | null = publicData?.ok ? publicData.community : null;
      let mine: Personal;
      if (personal?.status === 401) mine = { kind: "guest" };
      else if (personal && personal.status === 200 && personal.body?.ok && Array.isArray(personal.body.cards)) mine = { kind: "cards", cards: personal.body.cards };
      else mine = { kind: "error" };
      setLoaded({ period, community, personal: mine });
    });
    return () => { active = false; };
  }, [period]);

  const current = loaded?.period === period ? loaded : null;
  const periodName = period === "2026" ? "2026" : `${monthLabel(period)} ${period.slice(0, 4)}`;
  const heading = `Your ${periodName} Rewindz`;
  return <main className="mx-auto min-h-screen max-w-4xl px-4 py-10 sm:py-16">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-sm font-medium text-muted">Sparkz recap</p><h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{heading}</h1></div>
      <label className="text-sm text-muted">Period <select aria-label="Period" value={period} onChange={(event) => setPeriod(event.target.value)} className="ml-2 rounded-lg border border-border bg-background px-3 py-2 text-foreground">
        <option value="2026">2026</option>{Array.from({ length: 12 }, (_, i) => `${String(i + 1).padStart(2, "0")}`).map((month) => <option key={month} value={`2026-${month}`}>{monthLabel(`2026-${month}`)} 2026</option>)}
      </select></label>
    </div>
    {!current ? <p className="mt-10 text-muted">Loading your recap...</p> : <>
      {current.personal.kind === "guest" && <div className="mt-8 rounded-2xl border border-border bg-card p-5"><p className="font-medium">Sign in to see your personal recap.</p><a href="/profile" className="mt-3 inline-block text-sm text-primary underline">Sign in with Farcaster</a></div>}
      {current.personal.kind === "error" && <p role="alert" className="mt-8 rounded-2xl border border-border bg-card p-6 text-muted">Your recap could not load right now. Try again in a moment.</p>}
      {current.personal.kind === "cards" && current.personal.cards.length > 0 && <section aria-label="Your activity" className="mt-8 grid gap-4 sm:grid-cols-3">{current.personal.cards.map((card) => <CardView key={card.title} {...card} />)}</section>}
      {current.personal.kind === "cards" && current.personal.cards.length === 0 && <p className="mt-8 rounded-2xl border border-border bg-card p-6 text-muted">No boosts from you in {periodName}. Back a Hearth and it shows up here.</p>}
      {!current.community && <p role="alert" className="mt-8 rounded-2xl border border-border bg-card p-6 text-muted">The community recap could not load right now.</p>}
      {current.community && <section className="mt-8"><h2 className="mb-3 text-lg font-semibold">The Sparkz community</h2><article className="grid gap-4 rounded-2xl border border-border bg-card p-5 sm:grid-cols-3" aria-label="Community-wide recap">
        <div><p className="text-sm text-muted">Public Hearths started</p><p className="mt-1 text-2xl font-semibold">{current.community.hearths.toLocaleString()}</p></div>
        <div><p className="text-sm text-muted">Boosts sent</p><p className="mt-1 text-2xl font-semibold">{current.community.boosts.toLocaleString()}</p></div>
        <div><p className="text-sm text-muted">Merged pull requests</p><p className="mt-1 text-2xl font-semibold">{current.community.mergedPullRequests.toLocaleString()}</p></div>
      </article></section>}
    </>}
  </main>;
}
