import type { Metadata } from "next";
import Link from "next/link";
import { canonicalOrigin } from "@/lib/origin";
import { loadPublicHearths } from "@/lib/public-hearths";
import { CREATORZ_FOLD, creatorzName } from "@/lib/zao-seed";
import JoinTeamForm from "@/app/_components/JoinTeamForm";
import FirstHat from "@/app/_components/FirstHat";
import HitPic from "@/app/_components/HitPic";
import { hearthLogo } from "@/lib/hearth-logo";
import HearthDrift from "@/app/_components/HearthDrift";
import "../pages.css";
import "../words.css";

const BASE = canonicalOrigin();
const OG = `${BASE}/api/og?title=${encodeURIComponent("The ZAO")}&subtitle=${encodeURIComponent("Music first · Community second · Technology third")}`;

const DESCRIPTION =
  "Sparkz is part of The ZAO - ZTalent Artist Organization. The ZAO helps artists keep their credit, their data and their rights. Music first.";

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
    "fc:frame:button:2": "thezao.com",
    "fc:frame:button:2:action": "link",
    "fc:frame:button:2:target": "https://thezao.com",
  },
};

// Read per request: the zao-devz card's name comes from the live row.
export const dynamic = "force-dynamic";

const RETURNS = ["Credit", "Data", "Rights"];

// The ZAO's Hearths (scripts/seed-zao-projects.mjs creates them).
const PROJECTS = [
  { slug: CREATORZ_FOLD.slug, name: CREATORZ_FOLD.from_name, body: "The builders and creators. Open-source tools for artists." },
  { slug: "iman-afrikah", name: "IMan Afrikah", body: "Zambian artist and DJ. Back the music, catch the next set." },
  { slug: "zabal", name: "ZABAL", body: "The ZABAL community. Boost, climb and build it together." },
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
    title: "Credit, not speculation",
    body: "Sparkz records who helped. It sells no shares in a creator and makes no promises.",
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
  { label: "Website", value: "thezao.com", href: "https://thezao.com" },
  { label: "The lab", value: "zaoos.com", href: "https://zaoos.com" },
];

export default async function ZaoPage() {
  const hearths = await loadPublicHearths();
  const liveName = creatorzName(hearths);
  const pictures = new Map(hearths.map((h) => [h.slug, hearthLogo(h)]));
  const projects = PROJECTS.map((p) => (p.slug === CREATORZ_FOLD.slug ? { ...p, name: liveName } : p));

  return (
    <main className="pg pg-top">
      <h1>The ZAO</h1>
      <p className="pg-lead">
        Sparkz is part of The ZAO, the network behind it. The ZAO helps artists keep
        their credit, their data and their rights. Music is its first domain.
      </p>
      <HearthDrift across />

      {/* What artists keep with The ZAO */}
      <section className="pg-band">
        <h2 className="pg-lead">What artists keep</h2>
        <ul className="keep">
          {RETURNS.map((r) => (
            <li key={r} className="spark-text">{r}</li>
          ))}
        </ul>
        <p className="pg-small">Technology is the means, not the headline.</p>
      </section>

      {/* The ZAO's own Hearths */}
      <section className="pg-band">
        <h2 className="big">ZAO projects on Sparkz</h2>
        <p className="pg-lead">
          The ZAO&apos;s own projects, each one a Hearth. Back them now and show up for their next Spark.
        </p>
        <ul className="zao-wall">
          {projects.map(({ slug, name, body }) => (
            <li key={slug}>
              <Link href={`/c/${slug}`}>
                <HitPic image={pictures.get(slug)} />
                <b>{name}</b>
              </Link>
              <p>{body}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Principles */}
      <section className="pg-band">
        <h2 className="big">Principles</h2>
        <p className="pg-lead">
          Learned from watching creator platforms fail: speculation as the product,
          extraction dressed as &ldquo;for creators&rdquo;.
        </p>
        <ul className="tell">
          {PRINCIPLES.map((g) => (
            <li key={g.title}>
              <h3>{g.title}</h3>
              <p>{g.body}</p>
            </li>
          ))}
        </ul>
        <p className="pg-small">
          The ZAO&apos;s priority stack is music first, community second, technology third. Sparkz
          follows the same order: light a Hearth, grow it with real backing, one Spark at a time.
        </p>
      </section>

      {/* The first free hat: connect, then claim the ZAO Member hat from your own wallet */}
      <section id="hat" className="pg-band">
        <h2 className="big">Get your member badge</h2>
        <p className="pg-lead">
          Membership in The ZAO is a member badge, the ZAO Member hat below, that you cannot
          send or sell to anyone. The badge is free. When claiming opens, you connect a wallet
          and confirm in it, and you cover a small processing fee of a fraction of a cent.
        </p>
        <div className="zao-form">
          <FirstHat />
        </div>
      </section>

      {/* Join the team: name + wallet on one of the ZAO Hearths */}
      <section id="join" className="pg-band">
        <h2 className="big">Join the team</h2>
        <p className="pg-lead">
          Put your name on a ZAO Hearth. Nothing to buy and no wallet to connect: you type your
          wallet address (0x, on Base) into the form. This is the team list: the people who were
          here from the start.
        </p>
        <div className="zao-form">
          <JoinTeamForm sparks={projects.map(({ slug, name }) => ({ slug, name }))} />
        </div>
      </section>

      {/* Key facts */}
      <section className="pg-band">
        <h2 className="big">The short facts</h2>
        <dl className="facts">
          {FACTS.map(({ label, value, href }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {href ? (
                  <a href={href} target="_blank" rel="noreferrer" className="pg-link">
                    {value}
                  </a>
                ) : (
                  value
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
