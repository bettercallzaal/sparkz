import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { unstable_cache } from "next/cache";
import { getServiceClient } from "@/lib/supabase/server";
import { cacheSparkzSection, getCommunityConfig, loadCommunityRewindz, type CommunityConfig, type RewindzSection } from "@/lib/rewindz-community";

// Rendered per request so an errored source is never cached. The external fetches and the
// Sparkz database counts below both cache for 5 minutes, so a shared link cannot hammer the
// database (ZAODEVZ review on PR 522: "cache the Sparkz DB counts").
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ community: string }> }): Promise<Metadata> {
  const config = getCommunityConfig((await params).community);
  return config ? { title: `${config.name} Rewindz - Sparkz`, description: `${config.name} recap, ${config.period.label}.` } : {};
}

function Header({ config }: { config: CommunityConfig }) {
  return <div className="flex items-center gap-4">
    {config.logoUrl
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={config.logoUrl} alt={`${config.name} logo`} className="h-14 w-14 rounded-2xl object-contain" />
      : <div aria-hidden className="flex h-14 w-14 items-center justify-center rounded-2xl text-2xl font-semibold text-black" style={{ backgroundColor: config.accent }}>{config.name.slice(0, 1)}</div>}
    <div>
      <p className="text-sm font-medium text-muted">Rewindz, {config.period.label}</p>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{config.name}</h1>
      <p className="mt-1 text-sm text-muted">{config.tagline}</p>
    </div>
  </div>;
}

function Section({ section, accent }: { section: RewindzSection; accent: string }) {
  return <section className="mt-8" aria-label={section.heading}>
    <h2 className="mb-3 text-lg font-semibold">{section.heading}</h2>
    {section.status === "error"
      ? <p role="alert" className="rounded-2xl border border-border bg-card p-6 text-muted">{section.message}</p>
      : <>
        <div className="grid gap-4 sm:grid-cols-3">
          {section.cards.map((card) => <article key={card.title} className="rounded-2xl border border-border bg-card p-5" style={{ borderTopColor: accent, borderTopWidth: 3 }}>
            <p className="text-sm text-muted">{card.title}</p>
            <p className="mt-1 text-2xl font-semibold">{card.value}</p>
            <p className="mt-1 text-xs text-muted">{card.detail}</p>
          </article>)}
        </div>
        <p className="mt-3 text-xs text-muted">{section.credit}</p>
      </>}
  </section>;
}

export default async function CommunityRewindzPage({ params }: { params: Promise<{ community: string }> }) {
  const config = getCommunityConfig((await params).community);
  if (!config) notFound();
  const sections = await loadCommunityRewindz(config, {
    fetchFn: (url) => fetch(url, { next: { revalidate: 300 }, signal: AbortSignal.timeout(8000) }),
    db: getServiceClient,
    // Key = slug + both window bounds. Error and empty sections are not stored (see cacheSparkzSection).
    cacheSparkz: (run) => cacheSparkzSection(config, run, (fn, key) => unstable_cache(fn, key, { revalidate: 300 })()),
  });
  return <main className="mx-auto min-h-screen max-w-4xl px-4 py-10 sm:py-16">
    <Header config={config} />
    {sections.length === 0
      ? <p className="mt-8 rounded-2xl border border-border bg-card p-6 text-muted">{config.emptyNote}</p>
      : sections.map((section) => <Section key={section.source} section={section} accent={config.accent} />)}
  </main>;
}
