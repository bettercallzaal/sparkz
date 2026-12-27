import Link from "next/link";
import { loadPublicHearthsResult } from "@/lib/public-hearths";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import JoinForm from "./_components/JoinForm";
import JoinTeamForm from "./_components/JoinTeamForm";
import ActivityStrip from "./_components/ActivityStrip";
import MyHome from "./_components/MyHome";
import Showcase from "./_components/Showcase";
import Flame from "./_components/Flame";
import SafePic from "./_components/SafePic";
import HearthRing, { type Seat } from "./_components/HearthRing";
import { hearthLogo } from "@/lib/hearth-logo";
import { SONGCHAINN_PARTNER } from "@/lib/partner-songchainn";
import { smallPicture } from "@/lib/small-picture";
import { TOP_FIVE } from "@/lib/showcase";
import { loadLitHearths } from "@/lib/torches";
import "./home.css";
import { publicTestflightUrl } from "@/lib/admin-settings";
import { enabledProviders } from "@/lib/sign-in-providers";
import { signInWaysSentence } from "@/lib/sign-in-copy";

export const dynamic = "force-dynamic";

// What Sparkz is for, in three lines. Plain ZAO voice, from docs/strategy/positioning.md:
// back the album; member-owned, not SaaS.
const GOALS = [
  {
    h: "Back the work",
    p: "Every ZAO project gets a Hearth: a home where people back the show, the festival, and the music.",
  },
  {
    h: "Keep the record",
    p: "Every backer, helper and show is part of the record. The Hearth grows on it, and it stays in the open.",
  },
  {
    h: "Owned by its people",
    p: "Open source and member-owned. It is part of The ZAO, and nobody rents you a login.",
  },
];

// What the app does today, each one checked against the code on main (ORD-1244): Boost and
// Follow on a Hearth page, Sparks tab, Explore and Search.
const THINGS_TO_DO = [
  {
    h: "Boost a Hearth",
    p: "A free boost on a Hearth page says you back the work. Sign in once and it is one tap.",
  },
  {
    h: "Follow people",
    p: "Follow the Farcaster accounts behind a Hearth and keep up with what they do.",
  },
  {
    h: "See what a Hearth is doing",
    p: "Each Hearth page lists its backers, its links and its Sparks: events, moments and bounties.",
  },
  {
    h: "Find a Hearth",
    p: "Browse Explore or Search to find Hearths by name, type and status.",
  },
];

/** How many pictures fit round the fire without hiding each other. */
const SEATS = 14;

// Who sits round the fire: the front-page projects first, then the other projects, with an
// artist between each. Hearths with a picture sit down first; one without gets the flame, if
// there is a seat left. All of them are on Explore.
function seatsRoundTheFire(projects: Seat[], artists: Seat[]): Seat[] {
  const first = TOP_FIVE.map((t) => t.slug);
  const rank = (s: Seat) => (!s.image ? first.length + 1 : first.includes(s.slug) ? first.indexOf(s.slug) : first.length);
  const inOrder = [...projects].sort((a, b) => rank(a) - rank(b));
  const seats: Seat[] = [];
  for (let i = 0; i < Math.max(inOrder.length, artists.length) && seats.length < SEATS; i++) {
    if (inOrder[i]) seats.push(inOrder[i]);
    if (artists[i]) seats.push(artists[i]);
  }
  return seats.slice(0, SEATS);
}

// Zaal, 24 Dec 2026 (ORD-2564): a new person on a phone should know in five seconds what
// this is and what to tap. One button, the live feed, then the five projects
// (lib/showcase.ts). Everything longer is folded away below.
export default async function Home() {
  // Hearths owned by someone the viewer blocked are left out (migration 0009).
  // Also left out: Hearths whose owner blocked the viewer (fails closed: a failed read throws).
  const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
  // A failed read is "unavailable", and Showcase says so in place of the empty-list line.
  const hidden = unionSets(blockedByMe, blockedBy);
  const [list, lit] = await Promise.all([
    loadPublicHearthsResult(undefined, hidden),
    // The artists whose Hearths SONGCHAINN opened. A failed read is an empty list.
    loadLitHearths(SONGCHAINN_PARTNER, hidden),
  ]);
  const pictures: Record<string, string> = {};
  for (const h of list.hearths) {
    const picture = smallPicture(hearthLogo(h));
    if (picture) pictures[h.slug] = picture;
  }
  const artists: Seat[] = lit.map((a) => ({ slug: a.slug, name: a.name, image: smallPicture(a.image) }));
  const isArtist = new Set(lit.map((a) => a.slug));
  const projects: Seat[] = list.hearths
    .filter((h) => !isArtist.has(h.slug))
    .map((h) => ({ slug: h.slug, name: h.name, image: pictures[h.slug] ?? null }));
  const seats = seatsRoundTheFire(projects, artists);
  const betaUrl = await publicTestflightUrl();
  const firstStep = signInWaysSentence(enabledProviders());

  return (
    <main className="home w-full min-w-0 flex-1 overflow-x-clip">
      <MyHome />
      {/* Public home. In the iPhone app, hidden only when MyHome has signed-in work
          to show; guests can browse the same Hearth showcase as web visitors. */}
      <div className="[html[data-shell=ios][data-mine]_&]:hidden">
        <section className="fireside">
          <div className="fireside-words">
            <h1>Where The ZAO&apos;s projects live.</h1>
            <div>
              <p>
                <b>Everyone who helps, person or agent, gets fair credit.</b>
                A Hearth is a project&apos;s page: who helps, what it has done and what it needs.
              </p>
              <a href="#showcase" className="btn-spark">
                See the projects
              </a>
            </div>
          </div>
          <HearthRing seats={seats} />
        </section>

        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-14 px-4 pt-14 pb-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
          {/* The live feed first: the page should show it is alive before the list (desk #249). */}
          <section aria-labelledby="live-heading" className="lg:sticky lg:top-20">
            <h2 id="live-heading">
              Happening now
            </h2>
            <ActivityStrip pictures={pictures} />
          </section>
          <section id="showcase" aria-labelledby="projects-heading" className="scroll-mt-20">
            <h2 id="projects-heading">
              Projects
            </h2>
            <Showcase hearths={list.hearths} unavailable={list.status === "unavailable"} />
          </section>
        </div>

        {artists.length >= 6 && (
          <section className="faces" aria-labelledby="faces-heading">
            <div className="faces-head">
              <div>
                <h2 id="faces-heading">Artists with a Hearth</h2>
                <p>Their songs play right here on Sparkz.</p>
              </div>
              <Link href="/explore?music=1" className="btn-spark inline-flex items-center">
                Listen
              </Link>
            </div>
            <div className="faces-track">
              <FaceList artists={artists} />
              {/* The same faces again, so the row has no end. Hidden from the Tab key and screen readers. */}
              <FaceList artists={artists} copy />
            </div>
          </section>
        )}

        <div className="home-more">
          <div className="mx-auto max-w-5xl px-4 py-4">
            <Fold title="About Sparkz">
              <p className="mb-5">
                Sparkz is The ZAO&apos;s home for ZAO projects. Every project gets a Hearth: one home for
                the people who back it, help it and show up for it. {firstStep}
              </p>
              <p className="mb-4 flex flex-wrap gap-x-6">
                <Link href="/demo" className="inline-flex min-h-11 items-center text-accent hover:underline">
                  How it works
                </Link>
                {/* The iOS beta is website-only and appears only when its public link is configured. */}
                {betaUrl && (
                  <a
                    href={betaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center text-accent hover:underline [html[data-shell=ios]_&]:hidden"
                  >
                    Try the iOS beta
                  </a>
                )}
              </p>
              <div className="grid gap-x-12 gap-y-7 sm:grid-cols-2">
                {[...THINGS_TO_DO, ...GOALS].map((t) => (
                  <div key={t.h}>
                    <h3>{t.h}</h3>
                    <p>{t.p}</p>
                  </div>
                ))}
              </div>
            </Fold>
            <Fold title="Have a ZAO project?">
              <p className="mb-5">
                Hearths are for ZAO projects. Join The ZAO, then propose yours; Zaal approves who opens each Hearth. Join the list and we will be in touch.
              </p>
              <div className="max-w-md">
                <JoinForm interest="sparkz" />
              </div>
            </Fold>
            {/* Zaal, 2026-11-19: opening a Hearth stays allowlist-only, "but people can
                apply to be part of the sparkz team". Applications land in team_signups on
                the sparkz Hearth with source "apply"; admins read them at /admin/team. */}
            <Fold title="Help build Sparkz">
              <p className="mb-5">
                Sparkz is open source and built in the open with The ZAO. Any other collective can
                fork it for their own. Apply to the team with a name and a wallet.
              </p>
              <div className="max-w-md">
                <JoinTeamForm sparks={[{ slug: "sparkz", name: "Sparkz" }]} source="apply" />
              </div>
            </Fold>
          </div>
        </div>
      </div>
    </main>
  );
}

function FaceList({ artists, copy = false }: { artists: Seat[]; copy?: boolean }) {
  return (
    <ul aria-hidden={copy || undefined}>
      {artists.map((a) => (
        <li key={a.slug}>
          <Link href={`/c/${a.slug}`} tabIndex={copy ? -1 : undefined}>
            {a.image ? <SafePic src={a.image} lazy><span className="no-pic pic-out"><Flame /></span></SafePic> : <span className="no-pic pic-out"><Flame /></span>}
            <span className="fire-fade" aria-hidden />
            <b>{a.name}</b>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// A closed section a keyboard or screen reader can open: the browser's own disclosure.
function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details>
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}
