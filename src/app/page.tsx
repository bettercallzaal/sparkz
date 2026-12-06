import Link from "next/link";
import { loadPublicHearths } from "@/lib/public-hearths";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import { pickShowcase } from "@/lib/showcase";
import JoinForm from "./_components/JoinForm";
import JoinTeamForm from "./_components/JoinTeamForm";
import ActivityStrip from "./_components/ActivityStrip";
import MyHome from "./_components/MyHome";
import Showcase from "./_components/Showcase";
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
    p: "Open source and member-owned. Contributors earn through The ZAO; nobody rents you a login.",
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

// Design pass, Zaal 14 Nov 2026: simple, the goals visible, and the live ZAO Hearths up
// front. The showcase list is in lib/showcase.ts.
export default async function Home() {
  // Hearths owned by someone the viewer blocked are left out (migration 0009).
  // Also left out: Hearths whose owner blocked the viewer (fails closed: a failed read throws).
  const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
  const hearths = await loadPublicHearths(unionSets(blockedByMe, blockedBy));
  const { featured, others } = pickShowcase(hearths);
  const betaUrl = await publicTestflightUrl();
  const firstStep = signInWaysSentence(enabledProviders());

  return (
    <main className="w-full min-w-0 flex-1 overflow-x-hidden">
      <MyHome />
      {/* Public home. In the iPhone app, hidden only when MyHome has signed-in work
          to show; guests can browse the same Hearth showcase as web visitors. */}
      <div className="[html[data-shell=ios][data-mine]_&]:hidden">
        <section className="relative overflow-hidden">
          <div
            className="pointer-events-none absolute inset-0 -z-10"
            aria-hidden
            style={{
              background:
                "radial-gradient(120% 80% at 50% -10%, rgba(232,198,106,0.10), transparent 60%)",
            }}
          />
          <div className="mx-auto max-w-5xl px-4 pt-10 pb-8 sm:pt-14">
            <video
              className="h-14 w-14 rounded-xl"
              style={{ filter: "drop-shadow(0 8px 28px rgba(232,198,106,0.32))" }}
              autoPlay
              loop
              muted
              playsInline
              poster="/brand/sparkz-logo.png"
              aria-label="Sparkz - gold flame logo"
            >
              <source src="/brand/sparkz-logo.webm" type="video/webm" />
              <source src="/brand/sparkz-logo.mp4" type="video/mp4" />
            </video>
            <h1 className="mt-5 max-w-2xl text-[clamp(2rem,6.5vw,3.4rem)] font-bold leading-[1.02] tracking-tight">
              Back the album.
            </h1>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted">
              Sparkz is The ZAO&apos;s home for ZAO projects. {firstStep}
            </p>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
              Every project gets a Hearth: one home for the people who back it, help it and show
              up for it.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#showcase" className="btn-spark rounded-lg px-5 py-2.5 text-sm">
                See the Hearths
              </a>
              <Link
                href="/demo"
                className="rounded-lg border border-border px-5 py-2.5 text-sm hover:border-accent"
              >
                How it works
              </Link>
              {/* The iOS beta is website-only and appears only when its public link is configured. */}
              {betaUrl && (
                <a
                  href={betaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-accent px-5 py-2.5 text-sm text-accent hover:bg-accent/10 [html[data-shell=ios]_&]:hidden"
                >
                  Try the iOS beta
                </a>
              )}
            </div>
          </div>
        </section>

        <section id="showcase" className="mx-auto max-w-5xl scroll-mt-20 px-4 py-8">
          <h2 className="mb-4 text-sm font-medium uppercase tracking-wide text-muted">
            Live in The ZAO
          </h2>
          {/* The live feed first: the page should show it is alive before the cards (desk #249). */}
          <ActivityStrip />
          <Showcase featured={featured} others={others} />
        </section>

        <section className="border-t border-border">
          <div className="mx-auto max-w-5xl px-4 py-10">
            <h2 className="mb-4 text-sm font-medium uppercase tracking-wide text-muted">
              What you can do on Sparkz
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {THINGS_TO_DO.map((t) => (
                <div key={t.h}>
                  <div className="mb-1 font-semibold">{t.h}</div>
                  <p className="text-sm text-muted">{t.p}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-border">
          <div className="mx-auto max-w-5xl px-4 py-10">
            <h2 className="mb-4 text-sm font-medium uppercase tracking-wide text-muted">
              What Sparkz is for
            </h2>
            <div className="grid gap-4 sm:grid-cols-3">
              {GOALS.map((g) => (
                <div key={g.h}>
                  <div className="mb-1 font-semibold">{g.h}</div>
                  <p className="text-sm text-muted">{g.p}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-border">
          <div className="mx-auto max-w-5xl px-4 py-10">
            <h2 className="text-lg font-semibold">Have a ZAO project?</h2>
            <p className="mt-1 mb-4 text-sm text-muted">
              Hearths are for ZAO projects. Join The ZAO, then propose yours; Zaal approves who opens each Hearth. Join the list and we will be in touch.
            </p>
            <div className="max-w-md">
              <JoinForm interest="sparkz" />
            </div>
          </div>
        </section>

        {/* Zaal, 2026-11-19: opening a Hearth stays allowlist-only, "but people can
            apply to be part of the sparkz team". Applications land in team_signups on
            the sparkz Hearth with source "apply"; admins read them at /admin/team. */}
        <section className="border-t border-border">
          <div className="mx-auto max-w-5xl px-4 py-10">
            <h2 className="text-lg font-semibold">Help build Sparkz</h2>
            <p className="mt-1 mb-4 text-sm text-muted">
              Sparkz is open source and built in the open with The ZAO. Any other collective can
              fork it for their own. Apply to the team with a name and a wallet.
            </p>
            <div className="max-w-md">
              <JoinTeamForm sparks={[{ slug: "sparkz", name: "Sparkz" }]} source="apply" />
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
