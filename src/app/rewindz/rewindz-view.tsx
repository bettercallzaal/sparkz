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

export default function RewindzView() {
  const [period, setPeriod] = useState("2026");
  const [community, setCommunity] = useState<Community | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const query = `?period=${encodeURIComponent(period)}`;
    Promise.all([
      fetch(`/api/rewindz${query}`).then((res) => res.json()),
      fetch(`/api/rewindz/me${query}`).then(async (res) => ({ status: res.status, body: await res.json() })),
    ]).then(([publicData, personal]) => {
      if (!active) return;
      if (publicData.ok) setCommunity(publicData.community);
      setSignedIn(personal.status !== 401);
      setCards(personal.body.ok ? personal.body.cards : []);
      setLoading(false);
    }).catch(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [period]);

  const heading = period === "2026" ? "Your 2026 Rewindz" : `Your ${new Date(`${period}-01T00:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" })} ${period.slice(0, 4)} Rewindz`;
  return <main className="mx-auto min-h-screen max-w-4xl px-4 py-10 sm:py-16">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-sm font-medium text-muted">Sparkz recap</p><h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{heading}</h1></div>
      <label className="text-sm text-muted">Period <select aria-label="Period" value={period} onChange={(event) => setPeriod(event.target.value)} className="ml-2 rounded-lg border border-border bg-background px-3 py-2 text-foreground">
        <option value="2026">2026</option>{Array.from({ length: 12 }, (_, i) => `${String(i + 1).padStart(2, "0")}`).map((month) => <option key={month} value={`2026-${month}`}>{new Date(`2026-${month}-01T00:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" })} 2026</option>)}
      </select></label>
    </div>
    {loading ? <p className="mt-10 text-muted">Loading your recap…</p> : <>
      {!signedIn && <div className="mt-8 rounded-2xl border border-border bg-card p-5"><p className="font-medium">Sign in to see your personal recap.</p><a href="/profile" className="mt-3 inline-block text-sm text-primary underline">Sign in with Farcaster</a></div>}
      {signedIn && cards.length > 0 && <section aria-label="Your activity" className="mt-8 grid gap-4 sm:grid-cols-3">{cards.map((card) => <CardView key={card.title} {...card} />)}</section>}
      {signedIn && cards.length === 0 && <p className="mt-8 rounded-2xl border border-border bg-card p-6 text-muted">your 2026 starts here</p>}
      {community && <section className="mt-8"><h2 className="mb-3 text-lg font-semibold">The Sparkz community</h2><article className="grid gap-4 rounded-2xl border border-border bg-card p-5 sm:grid-cols-3" aria-label="Community-wide recap">
        <div><p className="text-sm text-muted">Public Hearths started</p><p className="mt-1 text-2xl font-semibold">{community.hearths.toLocaleString()}</p></div>
        <div><p className="text-sm text-muted">Boosts sent</p><p className="mt-1 text-2xl font-semibold">{community.boosts.toLocaleString()}</p></div>
        <div><p className="text-sm text-muted">Merged pull requests</p><p className="mt-1 text-2xl font-semibold">{community.mergedPullRequests.toLocaleString()}</p></div>
      </article></section>}
    </>}
  </main>;
}
