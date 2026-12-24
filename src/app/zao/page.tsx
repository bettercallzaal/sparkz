import type { Metadata } from "next";
import Link from "next/link";
import { canonicalOrigin } from "@/lib/origin";
import { loadPublicHearths } from "@/lib/public-hearths";
import { CREATORZ_FOLD, creatorzName } from "@/lib/zao-seed";
import JoinTeamForm from "@/app/_components/JoinTeamForm";
import FirstHat from "@/app/_components/FirstHat";

const BASE = canonicalOrigin();
const OG = `${BASE}/api/og?title=${encodeURIComponent("The ZAO")}&subtitle=${encodeURIComponent("Music first · Community second · Technology third")}`;

const DESCRIPTION =
  "Sparkz is part of The ZAO - ZTalent Artist Organization - a network bringing revenue share, data, and IP rights back to artists. Music first.";

export const metadata: Metadata = {
  title: "The ZAO - Sparkz",
  description: DESCRIPTION,
  openGraph: {
    title: "The ZAO - Sparkz",
    description: DESCRIPTION,
    url: `${BASE}/zao`,
    images: [{ url: OG, width: 1200, height: 630, alt: "The ZAO - Sparkz" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "The ZAO - Sparkz",
    description: "The network Sparkz is part of. Music first, community second, technology third.",
    images: [OG],
  },
  other: {
    "fc:miniapp": "true",
    "fc:frame": "vNext",
    "fc:frame:image": OG,
    "fc:frame:button:1": "Explore Hearths",
    "fc:frame:button:1:action": "link",
    "fc:frame:button:1:target": `${BASE}/explore`,
    "fc:frame:button:2": "thezao.xyz",
    "fc:frame:button:2:action": "link",
    "fc:frame:button:2:target": "https://www.thezao.xyz",
  },
};

// Read per request: the zao-devz card's name comes from the live row.
export const dynamic = "force-dynamic";

const RETURNS = ["Revenue share", "Data", "IP rights"];

// The ZAO's Hearths (scripts/seed-zao-projects.mjs creates them).
const PROJECTS = [
  { slug: CREATORZ_FOLD.slug, name: CREATORZ_FOLD.from_name, body: "The builders and creators. Open-source tools for artists." },
  { slug: "iman-afrikah", name: "IMan Afrikah", body: "Zambian artist and DJ. Back the music, catch the next set." },
  { slug: "zabal", name: "ZABAL", body: "The ZABAL community. Boost, climb, share the pool." },
  { slug: "coc-concertz", name: "COC Concertz", body: "The concert series. Back the next show before the lineup drops." },
  { slug: "zao-festivals", name: "ZAO Festivals", body: "ZAOstock and every festival The ZAO throws. Back the festival, be there." },
];

// Sparkz's principles, taken from the README's Principles list.
const PRINCIPLES = [
  {
    title: "Hearth first",
    body: "Every project opens as a Hearth with real people around it. Sparks are the events that grow it.",
  },
  {
    title: "Monetization tool, not a security",
    body: "Splits are revenue share (utility), not \"shares in the creator.\" No moon talk, no promises.",
  },
  {
    title: "Retention first",
    body: "Real engagement first - collabs, backing, community - not holder count.",
  },
  {
    title: "Generative, not extractive",
    body: "Symbiotic, not parasitic.",
  },
];

const FACTS = [
  { label: "ZAO stands for", value: "ZTalent Artist Organization" },
  { label: "What it is", value: "A network" },
  { label: "First domain", value: "Music" },
  { label: "Founded by", value: "Zaal (BetterCallZaal)" },
  { label: "Website", value: "thezao.xyz", href: "https://www.thezao.xyz" },
  { label: "The lab", value: "zaoos.com", href: "https://zaoos.com" },
];

export default async function ZaoPage() {
  const liveName = creatorzName(await loadPublicHearths());
  const projects = PROJECTS.map((p) => (p.slug === CREATORZ_FOLD.slug ? { ...p, name: liveName } : p));

  return (
    <main className="mx-auto max-w-2xl px-4 py-16 space-y-14">
      {/* Header */}
      <section>
        <p className="text-accent text-sm font-semibold mb-3 uppercase tracking-wider">
          The network
        </p>
        <h1 className="text-4xl font-bold mb-4">The ZAO</h1>
        <p className="text-muted text-lg leading-relaxed">
          Sparkz is part of The ZAO, the network behind it. The ZAO brings revenue
          share, data, and IP rights back to artists. Music is its first domain.
        </p>
        <p className="text-muted text-sm mt-3">
          Its priority stack is music first, community second, technology third. Sparkz
          follows the same order: light a Hearth, grow it with real backing, one Spark at a time.
        </p>
      </section>

      {/* Key facts */}
      <section>
        <div className="card-solid border border-border rounded-2xl divide-y divide-border">
          {FACTS.map(({ label, value, href }) => (
            <div
              key={label}
              className="flex items-center justify-between px-5 py-3 text-sm"
            >
              <span className="text-muted">{label}</span>
              <span className="font-medium">
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent hover:underline"
                  >
                    {value} ↗
                  </a>
                ) : (
                  value
                )}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* What artists keep with The ZAO */}
      <section>
        <h2 className="text-xl font-bold mb-5">What artists keep</h2>
        <div className="grid sm:grid-cols-3 gap-4">
          {RETURNS.map((r) => (
            <div key={r} className="card-solid border border-border rounded-xl p-5">
              <div className="font-bold text-sm text-accent">{r}</div>
            </div>
          ))}
        </div>
        <p className="text-muted text-sm mt-4 leading-relaxed">
          Technology is the means, not the headline.
        </p>
      </section>

      {/* Principles */}
      <section>
        <h2 className="text-xl font-bold mb-2">Principles</h2>
        <p className="text-muted text-sm mb-5 leading-relaxed">
          Learned from watching creator platforms fail: speculation as the product,
          extraction dressed as &ldquo;for creators&rdquo;.
        </p>
        <div className="space-y-3">
          {PRINCIPLES.map((g, i) => (
            <div key={g.title} className="card-solid rounded-xl p-4 flex gap-4">
              <div className="text-accent font-black text-sm shrink-0 w-5">
                {i + 1}
              </div>
              <div>
                <div className="font-semibold text-sm mb-1">{g.title}</div>
                <div className="text-muted text-xs leading-relaxed">{g.body}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* The ZAO's own Sparks */}
      <section>
        <h2 className="text-xl font-bold mb-2">ZAO projects on Sparkz</h2>
        <p className="text-muted text-sm mb-5 leading-relaxed">
          The ZAO&apos;s own projects, each one a Hearth. Back them now and show up for their next Spark.
        </p>
        <div className="grid sm:grid-cols-3 gap-4">
          {projects.map(({ slug, name, body }) => (
            <Link
              key={slug}
              href={`/c/${slug}`}
              className="card-solid border border-border rounded-xl p-5 hover:border-accent transition-colors"
            >
              <div className="font-bold text-sm text-accent mb-1">{name}</div>
              <div className="text-muted text-xs leading-relaxed">{body}</div>
            </Link>
          ))}
        </div>
      </section>

      {/* The first free hat: connect, then claim the ZAO Member hat from your own wallet */}
      <section id="hat">
        <h2 className="text-xl font-bold mb-2">Get your member badge</h2>
        <p className="text-muted text-sm mb-5 leading-relaxed">
          Membership in The ZAO is a member badge, the ZAO Member hat below, that you cannot
          send or sell to anyone. The badge is free. When claiming opens, you connect a wallet
          and confirm in it, and you cover a small processing fee of a fraction of a cent.
        </p>
        <FirstHat />
      </section>

      {/* Join the team: name + wallet on one of the ZAO Hearths */}
      <section id="join">
        <h2 className="text-xl font-bold mb-2">Join the team</h2>
        <p className="text-muted text-sm mb-5 leading-relaxed">
          Put your name on a ZAO Hearth. Nothing to buy and no wallet to connect: you type your
          wallet address (0x, on Base) into the form. This is the team list: the people who were
          here from the start.
        </p>
        <JoinTeamForm sparks={projects.map(({ slug, name }) => ({ slug, name }))} />
      </section>

      {/* CTAs */}
      <section className="flex flex-wrap gap-3">
        <a
          href="https://www.thezao.xyz"
          target="_blank"
          rel="noreferrer"
          className="px-5 py-2.5 text-sm border border-border rounded-lg text-muted hover:text-foreground hover:border-border/80 transition-colors"
        >
          thezao.xyz ↗
        </a>
        <a
          href="https://zaoos.com"
          target="_blank"
          rel="noreferrer"
          className="px-5 py-2.5 text-sm border border-border rounded-lg text-muted hover:text-foreground hover:border-border/80 transition-colors"
        >
          zaoos.com ↗
        </a>
      </section>
    </main>
  );
}
