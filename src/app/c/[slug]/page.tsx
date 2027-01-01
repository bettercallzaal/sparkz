import { FUND_NOTE, isCrowdstakeFundUrl } from "@/lib/hearth-fund";
import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { httpsHref } from "@/lib/safe-href";
import { repoLink } from "@/lib/repo-link";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServiceClient } from "@/lib/supabase/server";
import type { Hearth, HearthBacker } from "@/lib/supabase/types";
import type { OssHearthMetadata } from "@/lib/brand-audit/types";
import BoostForm from "@/app/_components/BoostForm";
import Avatar from "@/app/_components/Avatar";
import HypersnapProfile from "@/app/_components/HypersnapProfile";
import CopyButton from "@/app/_components/CopyButton";
import FollowButton from "@/app/_components/FollowButton";
import { MEMBER, publicBackers, type PublicBacker } from "@/lib/public-backers";
import LitWall from "@/app/_components/LitWall";
import HearthHero from "@/app/_components/HearthHero";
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
import SeasonPeople from "@/app/_components/SeasonPeople";
import { seasonPeople } from "@/lib/zabal-gamez-season-1";
import { timeAgo } from "@/lib/time-ago";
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
import { currentHearth } from "@/lib/zao-seed";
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
      data ? currentHearth({ ...(data as Pick<Hearth, "name" | "bio" | "metadata">), slug }) : null,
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
  people: Map<string, PublicBacker>;
}

async function load(slug: string): Promise<HearthView | null> {
  const supabase = getServiceClient();
  const { data: hearth } = await supabase
    .from("hearths")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (!hearth) return null;

  const c = currentHearth(hearth as Hearth);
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
    people: await publicBackers(backersList.map((b) => b.backer_id)),
  };
}

function BackerList({ backers, people }: { backers: HearthBacker[]; people: Map<string, PublicBacker> }) {
  return (
    <ul className="hearth-people">
      {backers.map((b) => {
        const who = people.get(b.backer_id) ?? { label: MEMBER, href: null };
        return (
          <li key={b.id}>
            <Flame className="h-7 w-7 shrink-0" />
            <span>
              {who.href ? (
                <a href={who.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                  {who.label}
                </a>
              ) : (
                who.label
              )}{" "}
              {b.kind === "boost" ? "boosted this" : "backed this"}
            </span>
            <span>{timeAgo(b.created_at)}</span>
          </li>
        );
      })}
    </ul>
  );
}

// The site a link goes to, shown beside its name.
function hostOf(href: string): string {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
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

  const { hearth, backers, boostCount, people } = view;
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
  const [scArtists, scSignal] = scLit || scHome ? await Promise.all([loadScArtists(), loadScSignal()]) : [null, null];
  const scMatch = scLit ? artistForHearth(hearth.slug, scArtists) : null;
  const scProfile = scMatch ? await loadScArtist(scMatch.slug) : null;
  const scGlowing = glowingHearths(scSignal).has(hearth.slug);
  // The signal links only to Hearths anyone can open (see SongchainnSignal).
  // Its musicians show here even when SONGCHAINN's feed does not answer.
  const musicians = scHome ? await loadLitHearths(SONGCHAINN_PARTNER, unionSets(blocked, blockedByOwners)) : [];
  const scOpen = new Set(musicians.map((h) => h.slug));
  // They sit under this Hearth too, so they are not listed a second time further down.
  const family = children.filter((c) => !scOpen.has(c.slug));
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

  const proposal = (await loadVoteRecord(hearth.id))[0] ?? null;
  // An open vote is the news on this page, so it leads the main column until it closes.
  const voting = proposal?.status === "voting";
  const votePanel = (
    <HearthVotePanel
      hearthId={hearth.id}
      proposal={proposal}
      signedIn={!!viewer}
      hasWallet={!!viewer?.address}
      admin={admin}
      canVeto={canVeto(viewer?.fid)}
      now={new Date().toISOString()}
    />
  );
  const hidden = hiddenIntegrations(hearth);
  const extraLinks = [
    ...(oss ? repoLink(oss) : []),
    ...(isCreator && fc?.username ? [{ label: `@${fc.username}`, href: `https://farcaster.xyz/${fc.username}` }] : []),
    ...(fc?.channel ? [{ label: `/${fc.channel}`, href: `https://farcaster.xyz/~/channel/${fc.channel}` }] : []),
    ...linkRow,
  ];
  // What this Hearth is connected to, in the same list as its links, never the same address twice.
  // The owner can hide any of these in settings.
  const connected = [...hearthIntegrations(hearth, emailCount), ...connectorCards].filter(
    (i) => i.connected && !hidden.includes(i.id) && !extraLinks.some((l) => l.href === i.href || l.label === i.value),
  );

  return (
    <main className="hearth mx-auto w-full max-w-5xl flex-1 px-4 pb-16">
      <SparkLit />
      <HearthViewEvent slug={hearth.slug} />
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

      <HearthHero
        picture={image ?? scMatch?.image ?? null}
        name={hearth.name}
        glowing={scGlowing}
        tools={
          <>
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
          </>
        }
      >
        {hearth.bio && <p className="hearth-bio">{hearth.bio}</p>}
        <p className="hearth-facts">
          <span className="capitalize">{hearth.type}</span>
          <span className="capitalize">{hearthStatusLabel(hearth.status)}</span>
          {tags.filter((t) => t.toLowerCase() !== hearth.type).map((t) => (
            <span key={t}>#{t}</span>
          ))}
          {parent && (
            <span>
              Part of <Link href={`/c/${parent.slug}`}>{parent.name}</Link>
            </span>
          )}
          {litBy && (
            <span>
              Lit by <Link href={`/t/${litBy.slug}`}>{litBy.name}</Link>
            </span>
          )}
          {torch && (
            <span>
              Runs on Sparkz. <Link href={`/t/${hearth.slug}`}>See the Hearths it lit</Link>
            </span>
          )}
        </p>
        <div className="hearth-row">
          <HearthActions
            slug={hearth.slug}
            name={hearth.name}
            ownerFid={hearth.owner_fid}
            ownerWallet={ownerWalletForViewer}
            channel={fc?.channel ?? undefined}
          />
          <FollowButton fid={hearth.owner_fid} />
        </div>
      </HearthHero>

      {musicians.length > 0 && (
        <section className="hearth-music" aria-labelledby="musicians">
          <h2 id="musicians">The musicians</h2>
          <LitWall lit={musicians} artists={scArtists} glowing={glowingHearths(scSignal)} />
        </section>
      )}


      <div className={`hearth-cols ${musicians.length > 0 ? "hearth-cols-low" : ""}`}>
      <aside className="hearth-side">
        {/* Boost engine: free public support signal (not a payment). The one Boost on the
            page (Zaal, 16 Nov: the header's Boost only jumped down to this box, "kinda weird").
            Beside the page on a computer, right under the header on a phone. */}
        <section id="boost" className="hearth-boost" style={{ "--heat": Math.min(1, backers.length / 10) } as CSSProperties}>
          <Flame className="hearth-fire" />
          <p className="hearth-count">
            {backers.length > 0 ? (
              <>
                <b>{backers.length}</b>
                {backers.length === 1 ? "backer keeps" : "backers keep"} this fire lit
              </>
            ) : (
              "Nobody has backed this yet. Be the first."
            )}
          </p>
          <h2>Back it with a free boost</h2>
          <BoostForm hearthId={hearth.id} initialBoosted={alreadyBoosted} />
        </section>

      {/* Per-Hearth hat (Zaal, week focus 5 Dec): shown only when an operator gave this Hearth
          its own hat. The member claims it from their own wallet, free, on Optimism. */}
      {!pending && hearthHatConfig(hearth.metadata) && (
        <section className="mb-8">
          <FirstHat hearth={hearth.slug} hearthName={hearth.name} boosted={alreadyBoosted} />
        </section>
      )}

      {!voting && votePanel}

      </aside>

      <div className="hearth-main">
      {voting && votePanel}
      {scProfile ? <SongchainnProfile artist={scProfile.artist} songs={scProfile.songs} glowing={scGlowing} /> : null}
      {scHome && scSignal ? <SongchainnSignal signal={scSignal} openHearths={scOpen} /> : null}

      {showBoostr && <BoostrPanel stats={boostrStats} />}

      <HearthContextPanel context={readContext(hearth.metadata)} />

      {family.length > 0 && (
        <section className="mb-6" aria-labelledby="hearth-children">
          <h2 id="hearth-children" className="mb-2 text-sm font-semibold">
            In {hearth.name} <span className="font-normal text-muted">({family.length})</span>
          </h2>
          <ul className="hearth-family">
            {family.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/c/${c.slug}`}
                  className="block hover:text-accent"
                >
                  <Avatar name={c.name} image={c.image} className="block" />
                  <span className="block">{c.name}</span>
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
                {isCreator && fc?.fid ? <HypersnapProfile fid={fc.fid} /> : null}
                {meta.about && (
                  <section className="mb-10">
                    <p className="max-w-[62ch] whitespace-pre-line text-lg leading-relaxed text-[#e2dac8]">{meta.about}</p>
                  </section>
                )}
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

                {/* Listen and watch - the Hearth's music and video links (doc 2491 PR 2). */}
                {(() => {
                  const media = readMedia(hearth.metadata);
                  if (media.length === 0) return null;
                  return (
                    <section className="mb-10 space-y-3">
                      <h2>Listen and watch</h2>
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

                <SeasonPeople people={seasonPeople(hearth.slug)} />

                {(extraLinks.length > 0 || connected.length > 0 || fundHref) && (
                  <section className="mb-10">
                    <h2>Links</h2>
                    <div className="hearth-links">
                      {extraLinks.map((l) => (
                        <a key={l.label + l.href} href={l.href} target={l.href.startsWith("/") ? undefined : "_blank"} rel="noreferrer">
                          {l.label}
                          <span>{hostOf(l.href)}</span>
                        </a>
                      ))}
                      {connected.map((i) =>
                        i.href ? (
                          <a key={i.id} href={i.href} target="_blank" rel="noreferrer">
                            {i.label}
                            <span>{i.sub}</span>
                          </a>
                        ) : (
                          <p key={i.id}>
                            {i.label}
                            <span>{i.value}</span>
                          </p>
                        ),
                      )}
                    </div>
                    {fundHref && (
                      <div className="mt-6">
                        <a href={fundHref} target="_blank" rel="noreferrer" className="btn-spark inline-flex items-center px-5">
                          Fund this Hearth
                        </a>
                        <p className="mt-2 text-xs text-muted">{FUND_NOTE}</p>
                      </div>
                    )}
                  </section>
                )}

                {/* Something true and recent on every Hearth, even one with nothing written yet. */}
                {backers.length > 0 && (
                  <section>
                    <h2>Lately</h2>
                    <BackerList backers={backers.slice(0, 5)} people={people} />
                  </section>
                )}
                {backers.length === 0 && !meta.about && extraLinks.length === 0 && connected.length === 0 && (
                  <p className="text-lg text-muted">This Hearth was just lit. Its story, links and backers will show here.</p>
                )}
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
                <h2 className="mb-3">Backers</h2>
                {backers.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted">
                    No backers yet. Be the first to boost it. No wallet needed.
                  </p>
                ) : (
                  <BackerList backers={backers} people={people} />
                )}
              </section>
            ),
          },
        ]}
      />
      </div>
      </div>
    </main>
  );
}
