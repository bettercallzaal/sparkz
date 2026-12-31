import { SONGCHAINN_HEARTH, SONGCHAINN_SITE } from "@/lib/songchainn-site";
import type { Metadata } from "next";
import Link from "next/link";
import { canonicalOrigin } from "@/lib/origin";
import "../pages.css";
import "../words.css";

const BASE = canonicalOrigin();

export const metadata: Metadata = {
  title: "Permissionless colabs - Sparkz",
  description: "Open protocols Sparkz builds on, what each one does on a Hearth today, and where to start building with them.",
  alternates: { canonical: `${BASE}/colabs` },
};

type Res = { label: string; href: string; note: string };
type Colab = { id: string; name: string; picture?: string; what: string; onSparkz: string[]; build: Res[] };

// Permissionless colabs (Zaal, 1 Dec 2026): open protocols anyone can build on without asking.
// "On Sparkz today" restates only what the code does; the comment on each line names the file.
const COLABS: Colab[] = [
  {
    id: "poidh",
    name: "poidh",
    what: "Pics or it didn't happen: open bounties on Base. Anyone can post a bounty with a reward, anyone can claim it with proof, and the funders vote on the winner. The reward sits in poidh's bounty program, not with a person.",
    onSparkz: [
      // src/app/_components/HearthBountiesTab.tsx
      "Every Hearth has a Bounties tab. A poidh bounty is a Spark opportunity on the Hearth.",
      // src/app/_components/CreateBountyForm.tsx
      "A Hearth owner opens a bounty from the Hearth page. They confirm it in their own Ethereum wallet, and Sparkz never holds the reward or a key.",
      // src/app/_components/CreateBountyForm.tsx ("Check first")
      "Check first tests the bounty without sending it, so nothing is sent or spent until you confirm in your wallet.",
      // src/app/_components/BountyView.tsx
      "Each linked bounty is read live from the public record: its text, funding, funders, claims and vote state.",
      // src/app/_components/EditHearthForm.tsx; src/lib/hearth-integrations.ts
      "Any existing poidh bounty can be linked to a Hearth from its settings.",
      // src/app/my-sparkz/MySparkzList.tsx
      "My Sparkz shows the bounties you are part of and links you to their claims.",
    ],
    build: [
      { label: "poidh.xyz", href: "https://poidh.xyz", note: "Post, fund, claim and vote on bounties" },
      { label: "poidh docs", href: "https://docs.poidh.xyz", note: "How bounties, claims and votes work" },
      { label: "Contract deployments", href: "https://docs.poidh.xyz/contracts/deployment.html", note: "Addresses on Base and other chains" },
      { label: "poidh app source", href: "https://github.com/picsoritdidnthappen/poidh-app", note: "The open-source app, with a SKILL.md for agents" },
      { label: "poidh v2 contracts", href: "https://github.com/picsoritdidnthappen/poidh-v2-contracts", note: "The bounty contracts" },
      { label: "Bounty best practices", href: "https://bettercallzaal.com/poidh-bounty-best-practices.html", note: "How The ZAO writes bounties that get real claims" },
      { label: "poidhz", href: "https://github.com/bettercallzaal/poidhz", note: "The ZAO's bounty rounds, judging pages and leaderboard" },
    ],
  },
  {
    id: "empire-builder",
    name: "Empire Builder",
    what: "Open tooling on Base for a project's community treasury: an Empire with a SmartVault treasury, leaderboards, boosters and reward distributions.",
    onSparkz: [
      // src/app/_components/LinkEmpireForm.tsx
      "A Hearth can be linked to an existing Empire, by its Empire ID, address or slug.",
      // src/app/_components/EmpireLeaderboard.tsx
      "A linked Hearth shows the Empire's live leaderboard, treasury and reward flow on its own page.",
      // src/app/empire/[id]
      "Any Empire has its own leaderboard page on Sparkz.",
      // src/app/admin/empire/coin/page.tsx
      "A Hearth can launch its coin through Empire Builder. The page shows who receives each fee and exactly what will be sent, and tests it first without sending anything. The owner confirms in their own Ethereum wallet.",
    ],
    build: [
      { label: "Empire Builder", href: "https://www.empirebuilder.world/landing", note: "Create and run an Empire" },
      { label: "Empire Builder docs", href: "https://empire-builder.gitbook.io/empire-builder-docs", note: "Empires, leaderboards, boosters, treasury, integration patterns" },
      { label: "Docs for agents (llms-full.txt)", href: "https://empire-builder.gitbook.io/empire-builder-docs/llms-full.txt", note: "The whole doc set as one file for AI agents" },
      { label: "Empire Builder API", href: "https://www.empirebuilder.world/api", note: "Public reads: empires, leaderboards, boosters, rewards" },
    ],
  },
  {
    id: "songchainn",
    name: "SONGCHAINN",
    picture: "/hearths/songchainn.png",
    what: "A music home where every artist has a profile, every song has its own player page, and what is hot today is published as open feeds anyone can read with no key. Its player can be framed on any site.",
    onSparkz: [
      // src/app/api/partners/songchainn/hearths/route.ts
      "SONGCHAINN opens a Hearth for each artist it verified. Each one sits under the SONGCHAINN Hearth and waits for review before it shows in public.",
      // src/app/api/partners/songchainn/sparks/route.ts
      "When an artist joins or releases a song, SONGCHAINN lights a Spark on their Hearth.",
      // src/lib/songchainn-feed.ts; src/app/_components/SongchainnSignal.tsx
      "The SONGCHAINN Torch and its Hearths show the live signal: today's top 10 and the latest moments, read from SONGCHAINN's open feeds.",
      // src/app/_components/SongchainnProfile.tsx; src/app/_components/SongchainnSongs.tsx
      "Each artist Hearth carries their real SONGCHAINN profile, with every song playable in place.",
      // src/lib/embeds/providers.ts
      "A SONGCHAINN song link posted on a Hearth plays in SONGCHAINN's own player.",
      // src/app/api/partners/songchainn/support/route.ts
      "Backing a Spark from Sparkz counts on SONGCHAINN too.",
      // src/app/api/partners/songchainn/token/route.ts
      "An artist's Clanker token can be attached to their Hearth, only once Base confirms that artist made it.",
    ],
    build: [
      { label: "SONGCHAINN", href: SONGCHAINN_SITE, note: "Stream the songs and support the artists" },
      { label: "SONGCHAINN Hearth", href: `https://trysparkz.com${SONGCHAINN_HEARTH}`, note: "The songs, the artists and the live signal" },
      { label: "Artists feed", href: `${SONGCHAINN_SITE}/feed/artists.json`, note: "Every artist's profile, open JSON, no key" },
      { label: "Signal feed", href: `${SONGCHAINN_SITE}/feed/signal.json`, note: "Today's top 10 and the latest moments" },
      { label: "Sparkz on SONGCHAINN", href: "https://trysparkz.com/t/songchainn", note: "The SONGCHAINN Torch and the Hearths it lit" },
    ],
  },
  {
    id: "audius",
    name: "Audius",
    what: "An open music network: artists upload tracks, fans stream them for free, and anyone can read the catalog through Audius's public API with no key.",
    onSparkz: [
      // src/app/api/audius/route.ts
      "Sparkz reads any artist's public Audius catalog by their handle: their latest tracks, play counts and profile link.",
    ],
    build: [
      { label: "audius.co", href: "https://audius.co", note: "Listen, upload and follow artists" },
      { label: "Audius docs", href: "https://docs.audius.org", note: "The public API, SDK and protocol" },
      { label: "Audius API", href: "https://api.audius.co", note: "Public reads: tracks, artists, playlists" },
    ],
  },
];

export default function ColabsPage() {
  return (
    <main className="pg pg-top">
      <h1>Permissionless colabs</h1>
      <p className="pg-lead">
        Sparkz builds on open protocols that anyone can use without asking. Here is what each one does on a Hearth
        today, and where to start if you want to build with it, on Sparkz or on your own.
      </p>
      <nav className="pg-go" aria-label="On this page">
        {COLABS.map((c) => (
          <a key={c.id} href={`#${c.id}`}>
            {c.name}
          </a>
        ))}
      </nav>

      {COLABS.map((c) => (
        <section key={c.id} id={c.id} className="colab" aria-labelledby={`${c.id}-name`}>
          <div>
            {c.picture && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.picture} alt="" className="colab-pic" loading="lazy" />
            )}
            <h2 id={`${c.id}-name`} className="big">{c.name}</h2>
          </div>
          <div>
            <p className="colab-what">{c.what}</p>
            <h3>On Sparkz today</h3>
            <ul>
              {c.onSparkz.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <h3>Build with {c.name}</h3>
            <ul>
              {c.build.map((r) => (
                <li key={r.href}>
                  <a href={r.href} target="_blank" rel="noopener noreferrer">
                    {r.label}
                  </a>
                  <small>{r.note}</small>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ))}

      <section className="pg-band">
        <h2 className="big">Want your project on Sparkz?</h2>
        <p className="pg-go">
          <Link href="/start" className="btn-spark">
            Start here
          </Link>
          <Link href="/help">Help</Link>
        </p>
      </section>
    </main>
  );
}
