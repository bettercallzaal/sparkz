import { FUND_NOTE, isCrowdstakeFundUrl } from "@/lib/hearth-fund";
import type { Metadata } from "next";
import { httpsHref } from "@/lib/safe-href";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServiceClient } from "@/lib/supabase/server";
import type { Hearth, HearthBacker } from "@/lib/supabase/types";
import type { OssHearthMetadata } from "@/lib/brand-audit/types";
import BoostForm from "@/app/_components/BoostForm";
import Avatar from "@/app/_components/Avatar";
import HypersnapProfile from "@/app/_components/HypersnapProfile";
import CopyButton from "@/app/_components/CopyButton";
import OwnerBadge from "@/app/_components/OwnerBadge";
import FollowButton from "@/app/_components/FollowButton";
import { publicBackerLabels } from "@/lib/public-backers";
import { viewerIds } from "@/lib/profile-privacy-server";
import HearthActions from "@/app/_components/HearthActions";
import PendingApprove from "@/app/_components/PendingApprove";
import Flame from "@/app/_components/Flame";
import FirstHat from "@/app/_components/FirstHat";
import { hearthHatConfig } from "@/lib/hats";
import SparkLit from "@/app/_components/SparkLit";
import HearthViewEvent from "@/app/_components/HearthViewEvent";
import EmpireLeaderboard from "@/app/_components/EmpireLeaderboard";
import HearthTabs from "@/app/_components/HearthTabs";
import HearthBountiesTab from "@/app/_components/HearthBountiesTab";
import { canonicalOrigin } from "@/lib/origin";
import { hearthIntegrations, hiddenIntegrations } from "@/lib/hearth-integrations";
import { connectorIntegrations } from "@/lib/hearth-connectors";
import { hearthLogo } from "@/lib/hearth-logo";
import HearthContextPanel from "@/app/_components/HearthContextPanel";
import BoostrPanel from "@/app/_components/BoostrPanel";
import RespectLeaderboard from "@/app/_components/RespectLeaderboard";
import { cachedOgRespectSource, cachedVoteWeightSource, zorConfig } from "@/lib/governance-weight";
import { buildRespectLeaderboard, MAX_RESPECT_PEOPLE } from "@/lib/respect-leaderboard";
import { BOOSTR_HEARTHS, fetchBoostrStats, RESPECT_LEADERBOARD_HEARTH_SLUG } from "@/lib/boostr";
import { getVerifiedEthAddresses } from "@/lib/hypersnap";
import { readContext } from "@/lib/hearth-context";
import MediaEmbed from "@/app/_components/MediaEmbed";
import { readMedia } from "@/lib/embeds/stored";
import { hearthPath, isDotSlug, playIndex } from "@/lib/hearth-media-meta";
import { buildHearthMetadata } from "@/lib/hearth-metadata";
import SparksPanel from "@/app/_components/SparksPanel";
import { hearthStatusLabel } from "@/lib/hearth-status";
import ReportMenu from "@/app/_components/ReportMenu";
import UnblockButton from "@/app/_components/UnblockButton";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { cookies } from "next/headers";
import { readSessionClaims, SESSION_COOKIE } from "@/lib/session";
import { isAdminAddress, isAdminFid } from "@/lib/admin-identities";
import { canViewHearth } from "@/lib/hearth-visibility";
import { canManageHearth } from "@/lib/can-manage";
import { viewerBoosted } from "@/lib/boost-state";
import { blockedOwnerOf, hearthOwnerIdentity } from "@/lib/moderation";
import { loadChildren, loadParent } from "@/lib/hearth-family";
import { isTorch, litBySlug, loadLitHearths, loadTorch } from "@/lib/torches";
import { SONGCHAINN_PARTNER, songchainnHearthSlug } from "@/lib/partner-songchainn";
import { artistForHearth, glowingHearths, loadScArtist, loadScArtists, loadScSignal } from "@/lib/songchainn-feed";
import SongchainnProfile from "@/app/_components/SongchainnProfile";
import SongchainnSignal from "@/app/_components/SongchainnSignal";
import { unionSets } from "@/lib/blocked-by-owner";
import { hearthPageGate } from "@/lib/hearth-page-gate";
import HearthVotePanel from "@/app/_components/HearthVotePanel";
import { publicRecord } from "@/lib/hearth-vote-store";
import { canVeto } from "@/lib/hearth-proposals";
import { songchainnLink } from "@/lib/songchainn-site";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { slug } = await params;
  const play = playIndex((await searchParams).play);
  try {
    const supabase = getServiceClient();
    const { data } = await supabase
      .from("hearths")
      .select("name, bio, metadata, owner_fid, owner_wallet")
      .eq("slug", slug)
      .maybeSingle();
    // The owner blocked this viewer: no name, bio or card in the metadata, the same as for
    // a missing slug. A failed block read throws into the catch below (default title).
    // Pending and rejected Hearths keep the default title and card too, so their name and bio
    // never reach a link preview (security review, 3 Dec 2026).
    const jar = await cookies();
    const claims = readSessionClaims(jar.get(SESSION_COOKIE)?.value);
    const visible = data ? (await hearthPageGate(data as Pick<Hearth, "owner_fid" | "owner_wallet">, claims)).visible : false;
    return buildHearthMetadata(
      data ? (data as Pick<Hearth, "name" | "bio" | "metadata">) : null,
      visible,
      slug,
      play,
      canonicalOrigin(),
    );
  } catch {
    // fall through to default
  }
  return { title: "Hearth" };
}

interface HearthView {
  hearth: Hearth;
  backers: HearthBacker[];
  boostCount: number;
}

async function load(slug: string): Promise<HearthView | null> {
  const supabase = getServiceClient();
  const { data: hearth } = await supabase
    .from("hearths")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (!hearth) return null;

  const c = hearth as Hearth;
  const { data: backers } = await supabase
    .from("hearth_backers")
    .select("*")
    .eq("hearth_id", c.id)
    .order("created_at", { ascending: false });

  const backersList = (backers as HearthBacker[]) ?? [];
  return {
    hearth: c,
    backers: backersList,
    boostCount: backersList.filter((b) => b.kind === "boost").length,
  };
}

function IntegrationCard({
  label,
  sub,
  value,
  connected,
  href,
}: {
  label: string;
  sub: string;
  value: string;
  connected: boolean;
  href?: string;
}) {
  const inner = (
    <div className={`glass glass-hover h-full p-3 ${connected ? "" : "opacity-60"}`}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{label}</span>
        <span
          className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-green-500" : "bg-zinc-600"}`}
        />
      </div>
      <div className="mt-0.5 text-[10px] uppercase tracking-wide text-muted">{sub}</div>
      <div
        className={`mt-2 truncate font-mono text-xs ${connected ? "text-foreground" : "text-muted"}`}
      >
        {value}
      </div>
    </div>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className="block">
      {inner}
    </a>
  ) : (
    inner
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="glass p-3 text-center sm:text-left">
      <div className="stat-num spark-text text-2xl font-bold">{value}</div>
      <div className="text-[11px] uppercase tracking-wide text-muted">{label}</div>
    </div>
  );
}

// The newest proposal on this Hearth with its public record. A failed read (for example
// before migration 0021 is applied) shows no vote panel content rather than breaking the page.
async function loadVoteRecord(hearthId: string) {
  try {
    return await publicRecord(getServiceClient(), hearthId, new Date());
  } catch (err) {
    console.error("[sparkz:hearth-vote-panel]", err);
    return [];
  }
}

export default async function HearthPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const play = playIndex((await searchParams).play);
  if (isDotSlug(slug)) notFound();
  const view = await load(slug);
  if (!view) notFound();

  const { hearth, backers, boostCount } = view;
  const jar = await cookies();
  const viewer = readSessionClaims(jar.get(SESSION_COOKIE)?.value);
  const admin = isAdminFid(viewer?.fid) || isAdminAddress(viewer?.address);
  if (!canViewHearth(hearth.metadata, hearth.owner_fid, viewer, admin, hearth.owner_wallet)) notFound();
  // The owner blocked this viewer: answer exactly as for a missing or hidden Hearth, with no
  // exception for admins (moderation has /admin/hearths). A failed block read also answers
  // 404 and logs: failing closed without a 500 that would say the Hearth exists.
  const gate = await hearthPageGate(hearth, viewer);
  if (!gate.visible) notFound();
  const blockedByOwners = gate.blockedBy;
  const ownerIdentity = hearthOwnerIdentity(hearth);
  // The owner wallet reaches client components only for the owner or an admin, who need it to
  // show owner-only controls. Everyone else gets null, so it is not in their page payload.
  const ownerWalletForViewer = canManageHearth(
    { fid: viewer?.fid ?? null, address: viewer?.address ?? null, admin },
    hearth.owner_fid,
    hearth.owner_wallet,
  )
    ? hearth.owner_wallet
    : null;
  const alreadyBoosted = viewerBoosted(backers, viewer);
  // The viewer blocked this Hearth's owner (migration 0009): show nothing of theirs, only
  // a way to unblock.
  const blocked = await viewerBlockedOwners();
  const blockedOwner = blockedOwnerOf(hearth, blocked);
  if (blockedOwner !== null) {
    return (
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
        <Link href="/explore" className="text-sm text-muted hover:text-foreground">
          &larr; Explore
        </Link>
        <section className="glass mt-6 p-5 text-sm">
          <h1 className="text-lg font-semibold">You blocked this creator</h1>
          <p className="mt-1 text-muted">
            Their Hearths and Sparks are hidden from you. Unblock to see this Hearth again.
          </p>
          <div className="mt-4">
            <UnblockButton hearthId={hearth.id} />
          </div>
        </section>
      </main>
    );
  }
  // ORD-1710: names by default; a private backer shows as "user #N". ORD-1176: otherwise a
  // nickname this viewer may see comes before the Farcaster name. No wallets here.
  const backerLabels = await publicBackerLabels(backers.map((b) => b.backer_id), await viewerIds(viewer));
  const oss = hearth.type === "oss" ? (hearth.metadata as OssHearthMetadata) : null;
  const fc = (hearth.metadata as { farcaster?: { fid?: number | null; username?: string | null; channel?: string | null } }).farcaster;
  const econ = (hearth.economic_config ?? {}) as {
    empire_address?: string | null;
    empire_id?: string | null;
    token_address?: string | null;
    agent?: string | null;
  };
  const emailCount = new Set(
    backers.filter((b) => b.backer_id.includes("@")).map((b) => b.backer_id),
  ).size;
  const showBoostr = BOOSTR_HEARTHS.has(hearth.slug);
  const showRespectLeaderboard = hearth.slug === RESPECT_LEADERBOARD_HEARTH_SLUG;
  const boostrStats = showBoostr || showRespectLeaderboard ? await fetchBoostrStats() : null;
  let respectData: Awaited<ReturnType<typeof buildRespectLeaderboard>> | null = null;
  let respectDataUnavailable = false;
  if (showRespectLeaderboard) {
    if (!boostrStats) {
      respectDataUnavailable = true;
    } else {
      const crewToResolve = boostrStats.crew.slice(0, MAX_RESPECT_PEOPLE);
      const zorIncluded = zorConfig() !== null;
      const balanceSource = zorIncluded
        ? cachedVoteWeightSource
        : { read: async (wallet: string) => ({ og: await cachedOgRespectSource.read(wallet) }) };
      try {
        const addresses = await Promise.all(crewToResolve.map((member) => getVerifiedEthAddresses(member.fid)));
        respectData = await buildRespectLeaderboard(
          boostrStats.crew.map((member, index) => ({
            name: member.username,
            fid: member.fid,
            addresses: index < crewToResolve.length ? addresses[index] ?? null : null,
          })),
          balanceSource,
          { includeZor: zorIncluded },
        );
      } catch (err) {
        console.error("[sparkz:respect-leaderboard]", err);
        respectDataUnavailable = true;
      }
    }
  }
  // Live connector spokes this Hearth has switched on (fail-soft; [] on any error).
  const connectorCards = await connectorIntegrations(hearth.id);
  const meta = hearth.metadata as {
    image?: string;
    review?: string;
    about?: string;
    tags?: string[];
    links?: {
      website?: string;
      github?: string;
      docs?: string;
      x?: string;
      farcaster?: string;
      discord?: string;
      bounties?: string;
      fund?: string;
    };
  };
  const image = hearthLogo(hearth);
  // The collective this Hearth sits under, and the Hearths under it (doc 2759: ZAO Music).
  const [parent, children] = await Promise.all([loadParent(hearth.parent_hearth_id, blockedByOwners), loadChildren(hearth.id, unionSets(blocked, blockedByOwners))]);
  // Torches (doc 2764): the app that opened this Hearth, and whether this Hearth is one.
  const litSlug = litBySlug(hearth.metadata);
  const litBy = litSlug && litSlug !== hearth.slug ? await loadTorch(litSlug, blockedByOwners) : null;
  const torch = isTorch(hearth);
  // A Hearth SONGCHAINN lit shows the artist's SONGCHAINN profile and songs; SONGCHAINN's own
  // Hearth shows the signal. Read live from songchainn.com; a failed read leaves them out.
  const scLit = (hearth.metadata as { partner?: unknown } | null)?.partner === SONGCHAINN_PARTNER;
  const scHome = hearth.slug === songchainnHearthSlug();
  const [scArtists, scSignal] = scLit || scHome ? await Promise.all([scLit ? loadScArtists() : null, loadScSignal()]) : [null, null];
  const scMatch = scLit ? artistForHearth(hearth.slug, scArtists) : null;
  const scProfile = scMatch ? await loadScArtist(scMatch.slug) : null;
  const scGlowing = glowingHearths(scSignal).has(hearth.slug);
  // The signal links only to Hearths anyone can open (see SongchainnSignal).
  const scOpen = scHome && scSignal ? new Set((await loadLitHearths(SONGCHAINN_PARTNER, unionSets(blocked, blockedByOwners))).map((h) => h.slug)) : new Set<string>();
  const pending = meta.review === "pending";
  const isCreator = hearth.type === "creator";
  const tags = Array.isArray(meta.tags) ? meta.tags : [];
  const links = meta.links ?? {};
  // https only, checked at render (lib/safe-href.ts): a stored javascript: link is dropped.
  const linkRow: { label: string; href: string }[] = (
    [
      ["Website", links.website],
      ["GitHub", links.github],
      ["Docs", links.docs],
      ["X", links.x],
      ["Farcaster", links.farcaster],
      ["Discord", links.discord],
      ["Bounties", links.bounties],
    ] as const
  ).flatMap(([label, raw]) => {
    const safe = httpsHref(raw);
    const href = safe && songchainnLink(safe);
    // Never a link from a Hearth to itself.
    return href && href !== `/c/${hearth.slug}` ? [{ label, href }] : [];
  });
  // The crowdstake fund (lib/hearth-fund.ts): its own button with the risk note, not a plain link.
  const fundHref = typeof links.fund === "string" && isCrowdstakeFundUrl(links.fund) ? links.fund : null;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
      <SparkLit />
      <HearthViewEvent slug={hearth.slug} />
      <Link href="/explore" className="text-sm text-muted hover:text-foreground">
        &larr; Explore
      </Link>

      {pending && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-accent-3/40 bg-accent-3/10 p-3 text-sm">
          <Flame className="h-5 w-5 shrink-0" />
          <span>
            This spark is <span className="font-semibold">pending review</span>. It is
            live for you to share, but stays out of Explore until an operator approves it.
          </span>
          <PendingApprove hearthId={hearth.id} />
        </div>
      )}

      <header className="mb-6 mt-4">
        <div className="flex items-start gap-4">
          <Avatar name={hearth.name} image={image ?? scMatch?.image ?? null} className={`h-16 w-16 text-2xl ${scGlowing ? "spark-glow" : ""}`} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">{hearth.name}</h1>
              <span className="rounded-md bg-black/40 px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted">
                {hearth.type}
              </span>
              <span className="rounded-md bg-accent/20 px-2 py-0.5 text-[10px] uppercase tracking-wide text-accent">
                {hearthStatusLabel(hearth.status)}
              </span>
              <OwnerBadge ownerFid={hearth.owner_fid} ownerWallet={ownerWalletForViewer} />
              <FollowButton fid={hearth.owner_fid} />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <CopyButton
              value={`${canonicalOrigin()}${hearthPath(hearth.slug) ?? "/"}`}
              label="Hearth link copied"
              className="h-8 w-8"
            />
            <ReportMenu
              targetType="hearth"
              targetId={hearth.id}
              hearthId={hearth.id}
              ownerFid={hearth.owner_fid}
              ownerWallet={ownerWalletForViewer}
              hasOwner={ownerIdentity !== null}
            />
          </div>
        </div>
        <HearthActions
          slug={hearth.slug}
          name={hearth.name}
          ownerFid={hearth.owner_fid}
          ownerWallet={ownerWalletForViewer}
          channel={fc?.channel ?? undefined}
        />
        {parent && (
          <p className="mt-3 text-sm text-muted">
            Part of{" "}
            <Link href={`/c/${parent.slug}`} className="font-medium text-foreground underline-offset-2 hover:underline">
              {parent.name}
            </Link>
          </p>
        )}
        {litBy && (
          <p className="mt-3 text-sm text-muted">
            Lit by{" "}
            <Link href={`/t/${litBy.slug}`} className="font-medium text-foreground underline-offset-2 hover:underline">
              {litBy.name}
            </Link>
          </p>
        )}
        {torch && (
          <p className="mt-3 text-sm text-muted">
            {hearth.name} is a Torch, an app that runs on Sparkz.{" "}
            <Link href={`/t/${hearth.slug}`} className="font-medium text-foreground underline-offset-2 hover:underline">
              See the Hearths it lit
            </Link>
          </p>
        )}
        {hearth.bio && <p className="mt-3 text-sm text-muted">{hearth.bio}</p>}
        {tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <span
                key={t}
                className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted"
              >
                {t}
              </span>
            ))}
          </div>
        )}
        {oss && (
          <a
            href={oss.repo_url}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-block text-sm text-accent hover:underline"
          >
            {oss.repo_owner}/{oss.repo_name} -&gt;
          </a>
        )}
        {/* The owner's profile card only on a Creator Hearth, where the Hearth is that
            person. On a culture, OSS or meme Hearth it read as if the Hearth were the owner. */}
        {fc?.fid && isCreator ? <HypersnapProfile fid={fc.fid} /> : null}
        {fc && (fc.channel || (isCreator && (fc.username || fc.fid))) && (
          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            {isCreator && fc.username && (
              <a
                href={`https://farcaster.xyz/${fc.username}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-accent hover:border-accent"
              >
                @{fc.username}
              </a>
            )}
            {fc.channel && (
              <a
                href={`https://farcaster.xyz/~/channel/${fc.channel}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-accent hover:border-accent"
              >
                /{fc.channel}
              </a>
            )}
            {isCreator && fc.fid && !fc.username && (
              <span className="rounded-full border border-border px-2 py-0.5 text-muted">
                fid {fc.fid}
              </span>
            )}
          </div>
        )}
        {linkRow.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {linkRow.map((l) => (
              <a
                key={l.label}
                href={l.href}
                target="_blank"
                rel="noreferrer"
                className="rounded-md border border-border px-3 py-1 text-xs text-muted hover:border-accent hover:text-foreground"
              >
                {l.label} -&gt;
              </a>
            ))}
          </div>
        )}
        {fundHref && (
          <div className="mt-4 rounded-md border border-border p-3">
            <a
              href={fundHref}
              target="_blank"
              rel="noreferrer"
              className="inline-block rounded-md bg-accent px-3 py-1 text-xs font-medium text-background hover:opacity-90"
            >
              Fund this Hearth -&gt;
            </a>
            <p className="mt-2 text-xs text-muted">{FUND_NOTE}</p>
          </div>
        )}
      </header>

      {scProfile ? <SongchainnProfile artist={scProfile.artist} songs={scProfile.songs} glowing={scGlowing} /> : null}
      {scHome && scSignal ? <SongchainnSignal signal={scSignal} openHearths={scOpen} /> : null}

      {/* Stats only once there is something to count; an all-zero row is noise. */}
      {backers.length + boostCount > 0 && (
        <div className="mb-6 grid grid-cols-2 gap-2">
          <Stat label="Backers" value={backers.length} />
          <Stat label="Boosts" value={boostCount} />
        </div>
      )}

      {/* Boost engine: free public support signal (not a payment). The one Boost on the
          page (Zaal, 16 Nov: the header's Boost only jumped down to this box, "kinda weird"),
          so it sits right under the header. */}
      <section id="boost" className="glass mb-8 scroll-mt-20 p-4">
        <h2 className="mb-1 text-sm font-medium">Boost {hearth.name}</h2>
        <p className="mb-3 text-xs text-muted">Back the work with a free boost.</p>
        <BoostForm hearthId={hearth.id} initialBoosted={alreadyBoosted} boostCount={boostCount} />
      </section>

      {/* Per-Hearth hat (Zaal, week focus 5 Dec): shown only when an operator gave this Hearth
          its own hat. The member claims it from their own wallet, free, on Optimism. */}
      {!pending && hearthHatConfig(hearth.metadata) && (
        <section className="mb-8">
          <FirstHat hearth={hearth.slug} hearthName={hearth.name} boosted={alreadyBoosted} />
        </section>
      )}

      <HearthVotePanel
        hearthId={hearth.id}
        proposal={(await loadVoteRecord(hearth.id))[0] ?? null}
        signedIn={!!viewer}
        admin={admin}
        canVeto={canVeto(viewer?.fid)}
        now={new Date().toISOString()}
      />

      {showBoostr && <BoostrPanel stats={boostrStats} />}

      <HearthContextPanel context={readContext(hearth.metadata)} />

      {children.length > 0 && (
        <section className="mb-6" aria-labelledby="hearth-children">
          <h2 id="hearth-children" className="mb-2 text-sm font-semibold">
            In {hearth.name} <span className="font-normal text-muted">({children.length})</span>
          </h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {children.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/c/${c.slug}`}
                  className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-2 py-2 text-sm hover:bg-black/20"
                >
                  <Avatar name={c.name} image={c.image} className="h-8 w-8 shrink-0 text-sm" />
                  <span className="truncate">{c.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <HearthTabs
        panes={[
          {
            id: "about",
            label: "About",
            content: (
              <>

                {econ.empire_id && (
                  <div className="web-only">
                    <section className="mb-8">
                      <h2 className="mb-3 text-sm font-medium">Empire leaderboard</h2>
                      <div className="card-solid p-4">
                        <EmpireLeaderboard empireId={econ.empire_id} showHeader={false} />
                      </div>
                    </section>
                  </div>
                )}

                {meta.about && (
                  <section className="mb-8">
                    <h2 className="mb-3 text-sm font-medium">About</h2>
                    <div className="card-solid p-4">
                      <p className="whitespace-pre-line text-sm leading-relaxed text-muted">
                        {meta.about}
                      </p>
                    </div>
                  </section>
                )}

                {/* Listen and watch - the Hearth's music and video links (doc 2491 PR 2). */}
                {(() => {
                  const media = readMedia(hearth.metadata);
                  if (media.length === 0) return null;
                  return (
                    <section className="space-y-3">
                      <h2 className="text-sm font-medium text-muted">Listen and watch</h2>
                      <div className="space-y-2">
                        {media.map((m, i) => (
                          <div key={m.url} id={`play-${i}`} className="scroll-mt-20">
                            <MediaEmbed
                              media={m}
                              autoPlay={play === i}
                              sharePath={hearthPath(slug, i) ?? "/"}
                              shareText={`${m.title ?? "Listen"} on ${hearth.name}`}
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                })()}

                {/* Integrations - the Spark as a hub. Connected first, available ones dimmed. */}
                {(() => {
                  const hidden = hiddenIntegrations(hearth);
                  const integrations = [...hearthIntegrations(hearth, emailCount), ...connectorCards]
                    // Only connected integrations show publicly; the rest stay on Manage.
                    .filter((i) => !hidden.includes(i.id) && i.connected);
                  if (integrations.length === 0) return null;
                  const liveCount = integrations.length;
                  return (
                    <section className="mb-8">
                      <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-sm font-medium">Integrations</h2>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-muted">{liveCount} live</span>
                          <Link
                            href={`/c/${hearth.slug}/settings`}
                            className="text-xs text-muted hover:text-accent"
                          >
                            Manage
                          </Link>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {integrations.map((i) => (
                          <IntegrationCard
                            key={i.id}
                            label={i.label}
                            sub={i.sub}
                            value={i.value}
                            connected={i.connected}
                            href={i.href}
                          />
                        ))}
                      </div>
                    </section>
                  );
                })()}
              </>
            ),
          },
          {
            id: "sparks",
            label: "Sparks",
            content: (
              <SparksPanel
                slug={hearth.slug}
                hearthId={hearth.id}
                counts={{ backers: backers.length, boosts: boostCount }}
                ownerFid={hearth.owner_fid}
                ownerWallet={ownerWalletForViewer}
                hasOwner={ownerIdentity !== null}
              />
            ),
          },
          {
            id: "bounties",
            label: "Bounties",
            content: (
              <HearthBountiesTab
                hearthId={hearth.id}
                hearthName={hearth.name}
                ownerFid={hearth.owner_fid == null ? null : Number(hearth.owner_fid)}
                ownerWallet={ownerWalletForViewer}
              />
            ),
          },
          {
            id: "backers",
            label: "Backers",
            count: backers.length,
            content: (
              <section>
                {showRespectLeaderboard && (
                  <div className="mb-6">
                    <RespectLeaderboard result={respectData} dataUnavailable={respectDataUnavailable} />
                  </div>
                )}
                <h2 className="mb-3 text-sm font-medium">Backers</h2>
                {backers.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted">
                    No backers yet. Be the first - boost above, no wallet needed.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {backers.map((b) => (
                      <li
                        key={b.id}
                        className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-2.5 text-sm"
                      >
                        <span className="flex items-center gap-2">
                          <span className="h-1.5 w-1.5 rounded-full bg-accent-3" />
                          {backerLabels.get(b.backer_id) ?? "a supporter"}
                        </span>
                        <span className="text-xs uppercase tracking-wide text-muted">{b.kind}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ),
          },
        ]}
      />
    </main>
  );
}
