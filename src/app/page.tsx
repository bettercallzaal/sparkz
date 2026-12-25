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
import { publicTestflightUrl } from "@/lib/admin-settings";
import { enabledProviders } from "@/lib/sign-in-providers";
import { signInWaysSentence } from "@/lib/sign-in-copy";
import { googleWebClientId } from "@/lib/google-web";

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

// Zaal, 24 Dec 2026 (ORD-2564): a new person on a phone should know in five seconds what
// this is and what to tap. One button, the live feed, then the five projects
// (lib/showcase.ts). Everything longer is folded away below.
export default async function Home() {
  // Hearths owned by someone the viewer blocked are left out (migration 0009).
  // Also left out: Hearths whose owner blocked the viewer (fails closed: a failed read throws).
  const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
  // A failed read is "unavailable", and Showcase says so in place of the empty-list line.
  const list = await loadPublicHearthsResult(undefined, unionSets(blockedByMe, blockedBy));
  const betaUrl = await publicTestflightUrl();
  const providers = enabledProviders();
  // Google can be on for the website alone (lib/google-web.ts) while providers.google is off.
  const firstStep = signInWaysSentence({ ...providers, google: providers.google || googleWebClientId() !== null });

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
          <div className="mx-auto max-w-5xl px-4 pt-6 pb-6 sm:pt-12">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/sparkz-logo.png"
              alt=""
              width={48}
              height={48}
              className="h-12 w-12 rounded-xl"
              style={{ filter: "drop-shadow(0 8px 28px rgba(232,198,106,0.32))" }}
            />
            <h1 className="mt-4 max-w-2xl text-[clamp(1.9rem,6.5vw,3.2rem)] font-bold leading-[1.05] tracking-tight">
              Where The ZAO&apos;s projects live.
            </h1>
            <p className="mt-3 max-w-xl text-lg leading-snug">
              Everyone who helps, person or agent, gets fair credit.
            </p>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
              A Hearth is a project&apos;s page: who helps, what it has done and what it needs.
            </p>
            <a href="#showcase" className="btn-spark mt-5 inline-flex min-h-12 items-center rounded-lg px-6 text-base">
              See the projects
            </a>
          </div>
        </section>

        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-8 px-4 pb-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
          {/* The live feed first: the page should show it is alive before the list (desk #249). */}
          <section aria-labelledby="live-heading">
            <h2 id="live-heading" className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">
              Latest activity
            </h2>
            <ActivityStrip />
          </section>
          <section id="showcase" aria-labelledby="projects-heading" className="scroll-mt-20">
            <h2 id="projects-heading" className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">
              Projects
            </h2>
            <Showcase hearths={list.hearths} unavailable={list.status === "unavailable"} />
          </section>
        </div>

        <div className="border-t border-border">
          <div className="mx-auto max-w-5xl px-4 py-4">
            <Fold title="About Sparkz">
              <p className="mb-4 text-sm text-muted">
                Sparkz is The ZAO&apos;s home for ZAO projects. Every project gets a Hearth: one home for
                the people who back it, help it and show up for it. {firstStep}
              </p>
              <p className="mb-4 flex flex-wrap gap-x-5 text-sm">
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
              <div className="grid gap-4 sm:grid-cols-2">
                {[...THINGS_TO_DO, ...GOALS].map((t) => (
                  <div key={t.h}>
                    <h3 className="mb-1 font-semibold">{t.h}</h3>
                    <p className="text-sm text-muted">{t.p}</p>
                  </div>
                ))}
              </div>
            </Fold>
            <Fold title="Have a ZAO project?">
              <p className="mb-4 text-sm text-muted">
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
              <p className="mb-4 text-sm text-muted">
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

// A closed section a keyboard or screen reader can open: the browser's own disclosure.
function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details>
      <summary className="flex min-h-12 cursor-pointer items-center font-semibold">{title}</summary>
      <div className="pb-6">{children}</div>
    </details>
  );
}
