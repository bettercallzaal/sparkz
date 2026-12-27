import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getServiceClient } from "@/lib/supabase/server";
import type { Hearth } from "@/lib/supabase/types";
import HearthHero from "@/app/_components/HearthHero";
import LitWall from "@/app/_components/LitWall";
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
import { isTorch, loadLitHearths, torchPartnerId, MAX_LIT } from "@/lib/torches";
import { SONGCHAINN_PARTNER } from "@/lib/partner-songchainn";
import { glowingHearths, loadScArtists, loadScSignal } from "@/lib/songchainn-feed";
import SongchainnSignal from "@/app/_components/SongchainnSignal";
import { songchainnLink } from "@/lib/songchainn-site";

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
  const lit = await loadLitHearths(torchPartnerId(hearth), unionSets(blocked, gate.blockedBy));
  const [scArtists, signal] = songchainn ? await Promise.all([loadScArtists(), loadScSignal()]) : [null, null];
  const glowing = glowingHearths(signal);
  const meta = hearth.metadata as { links?: { website?: string } };
  const safeSite = httpsHref(meta.links?.website);
  const siteHref = safeSite && songchainnLink(safeSite);
  // Its own Hearth is linked right next to this, so a site that leads there is left out.
  const site = siteHref === `/c/${hearth.slug}` ? null : siteHref;

  return (
    <main className="hearth torch mx-auto w-full max-w-5xl flex-1 px-4 pb-20">
      <HearthHero picture={hearthLogo(hearth)} name={hearth.name} glowing={glowing.size > 0}>
        <p className="hearth-bio">{hearth.bio ?? "An app that runs on Sparkz and carries the fire out to its own site."}</p>
        <p className="hearth-facts">
          <span>A Torch on Sparkz</span>
          <span>
            {lit.length}
            {lit.length >= MAX_LIT ? "+" : ""} {lit.length === 1 ? "Hearth" : "Hearths"} lit
          </span>
          <Link href="/explore">Explore</Link>
        </p>
        <div className="hearth-row">
          {site ? (
            <a href={site} target="_blank" rel="noopener noreferrer" className="btn-spark inline-flex items-center">
              Open {hearth.name}
            </a>
          ) : null}
          <Link href={`/c/${hearth.slug}`} className="torch-link">
            Its Hearth and Sparks
          </Link>
        </div>
      </HearthHero>

      <section aria-labelledby="torch-lit">
        <h2 id="torch-lit">Hearths lit by {hearth.name}</h2>
        {lit.length === 0 ? (
          <p className="mt-2 text-muted">None live yet. They show here once approved.</p>
        ) : (
          <LitWall lit={lit} artists={scArtists} glowing={glowing} />
        )}
      </section>

      {signal ? <SongchainnSignal signal={signal} openHearths={new Set(lit.map((h) => h.slug))} /> : null}
    </main>
  );
}
