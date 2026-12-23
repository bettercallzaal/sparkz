import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getServiceClient } from "@/lib/supabase/server";
import type { Hearth } from "@/lib/supabase/types";
import Avatar from "@/app/_components/Avatar";
import { hearthLogo } from "@/lib/hearth-logo";
import { httpsHref } from "@/lib/safe-href";
import { isPublicReview } from "@/lib/sanitize";
import { canViewHearth } from "@/lib/hearth-visibility";
import { readSessionClaims, SESSION_COOKIE } from "@/lib/session";
import { isAdminAddress, isAdminFid } from "@/lib/admin-identities";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { blockedOwnerOf } from "@/lib/moderation";
import { hearthPageGate } from "@/lib/hearth-page-gate";
import { unionSets } from "@/lib/blocked-by-owner";
import { isTorch, loadLitHearths, torchPartnerId, MAX_LIT, type TorchRelative } from "@/lib/torches";
import { SONGCHAINN_PARTNER } from "@/lib/partner-songchainn";
import { glowingHearths, loadScArtists, loadScSignal, type ScArtist } from "@/lib/songchainn-feed";
import SparkCount from "@/app/_components/SparkCount";
import SongchainnSignal from "@/app/_components/SongchainnSignal";
import { songchainnLink } from "@/lib/songchainn-site";
import Flame from "@/app/_components/Flame";

export const dynamic = "force-dynamic";

// A Torch's page (doc 2764): the app, its site, and every public Hearth it lit. The Torch
// is a Hearth underneath, so the same visibility rules apply: a pending Torch is seen only
// by its owner and admins, and a blocked owner's Torch is not shown.

async function loadHearth(slug: string): Promise<Hearth | null> {
  try {
    const { data } = await getServiceClient().from("hearths").select("*").eq("slug", slug).maybeSingle();
    return (data as Hearth | null) ?? null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const h = await loadHearth(slug);
  if (!h || !isTorch(h) || !isPublicReview(h.metadata)) return { title: "Torch" };
  // The owner blocked this viewer (or the block read failed): the default title, as for a
  // missing Torch, so the name and bio never reach the page head.
  const claims = readSessionClaims((await cookies()).get(SESSION_COOKIE)?.value);
  if (!(await hearthPageGate(h, claims)).visible) return { title: "Torch" };
  const desc = h.bio ?? `${h.name} runs on Sparkz.`;
  return {
    title: `${h.name} Torch`,
    description: desc,
    openGraph: { title: `${h.name} - a Sparkz Torch`, description: desc, type: "website" },
  };
}

export default async function TorchPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const hearth = await loadHearth(slug);
  if (!hearth || !isTorch(hearth)) notFound();

  const jar = await cookies();
  const viewer = readSessionClaims(jar.get(SESSION_COOKIE)?.value);
  const admin = isAdminFid(viewer?.fid) || isAdminAddress(viewer?.address);
  if (!canViewHearth(hearth.metadata, hearth.owner_fid, viewer, admin, hearth.owner_wallet)) notFound();
  // The owner blocked this viewer: answer as for a missing Torch, with no admin exception.
  // A failed block read is not visible either (hearthPageGate fails closed).
  const gate = await hearthPageGate(hearth, viewer);
  if (!gate.visible) notFound();
  const blocked = await viewerBlockedOwners();
  if (blockedOwnerOf(hearth, blocked)) notFound();

  // Lit Hearths leave out owners the viewer blocked and owners who blocked the viewer.
  const partner = torchPartnerId(hearth);
  // SONGCHAINN's Torch carries its live signal, and its artists' real pictures and streams.
  const songchainn = partner === SONGCHAINN_PARTNER;
  const litRaw = await loadLitHearths(torchPartnerId(hearth), unionSets(blocked, gate.blockedBy));
  const [scArtists, signal] = songchainn ? await Promise.all([loadScArtists(), loadScSignal()]) : [null, null];
  const glowing = glowingHearths(signal);
  const byHearth = new Map((scArtists ?? []).map((a) => [a.hearth_slug, a] as const));
  // Most streamed first when SONGCHAINN says so; otherwise the name order the Torch always had.
  const lit: (TorchRelative & { sc: ScArtist | null })[] = litRaw
    .map((h) => ({ ...h, sc: byHearth.get(h.slug) ?? null }))
    .sort((a, b) => (b.sc?.plays ?? -1) - (a.sc?.plays ?? -1));
  const meta = hearth.metadata as { links?: { website?: string } };
  const safeSite = httpsHref(meta.links?.website);
  const siteHref = safeSite && songchainnLink(safeSite);
  // Its own Hearth is linked right next to this, so a site that leads there is left out.
  const site = siteHref === `/c/${hearth.slug}` ? null : siteHref;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
      <Link href="/explore" className="text-sm text-muted hover:text-foreground">
        &larr; Explore
      </Link>

      <header className="mb-6 mt-4 flex items-start gap-4">
        <Avatar name={hearth.name} image={hearthLogo(hearth)} className="h-16 w-16 text-2xl" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{hearth.name}</h1>
            <span className="rounded-md bg-accent/20 px-2 py-0.5 text-[10px] uppercase tracking-wide text-accent">
              Torch
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">An app that runs on Sparkz and carries the fire out to its own site.</p>
          {hearth.bio ? <p className="mt-3 text-sm">{hearth.bio}</p> : null}
          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            {site ? (
              <a href={site} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                Open {hearth.name}
              </a>
            ) : null}
            <Link href={`/c/${hearth.slug}`} className="text-muted hover:text-foreground">
              Its Hearth and Sparks
            </Link>
          </div>
        </div>
      </header>

      {signal ? <SongchainnSignal signal={signal} openHearths={new Set(litRaw.map((h) => h.slug))} /> : null}

      <section className="glass p-4">
        <h2 className="text-lg font-semibold">
          Hearths lit by {hearth.name}{" "}
          <span className="text-sm font-normal text-muted">
            ({lit.length}
            {lit.length >= MAX_LIT ? "+" : ""})
          </span>
        </h2>
        {lit.length === 0 ? (
          <p className="mt-2 text-sm text-muted">None live yet. They show here once approved.</p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {lit.map((h) => (
              <li key={h.slug}>
                <Link
                  href={`/c/${h.slug}`}
                  className={`glass glass-hover flex items-center gap-3 p-3 ${glowing.has(h.slug) ? "spark-glow" : ""}`}
                >
                  <Avatar name={h.name} image={h.image ?? h.sc?.image ?? null} className="h-10 w-10 text-base" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{h.name}</span>
                    {h.sc ? (
                      <span className="flex items-center gap-2 text-xs text-muted">
                        <SparkCount n={h.sc.plays} className="text-sm" /> {h.sc.songs} {h.sc.songs === 1 ? "song" : "songs"}
                      </span>
                    ) : null}
                  </span>
                  {glowing.has(h.slug) ? <Flame className="h-4 w-4 shrink-0 flame-live" /> : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
