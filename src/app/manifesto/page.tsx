import type { Metadata } from "next";
import Link from "next/link";
import { canonicalOrigin } from "@/lib/origin";
import HearthDrift from "@/app/_components/HearthDrift";
import "../pages.css";
import "../words.css";

const BASE = canonicalOrigin();
const OG = `${BASE}/api/og?title=${encodeURIComponent("The Sparkz Manifesto")}&subtitle=${encodeURIComponent("Generative, not extractive. Symbiotic, not parasitic.")}`;

export const metadata: Metadata = {
  title: "Manifesto - Sparkz",
  description:
    "The Sparkz cultural manifesto: light a Hearth, grow it with sparks. Generative, not extractive. Symbiotic, not parasitic. Culture first.",
  openGraph: {
    title: "The Sparkz Manifesto",
    description:
      "Back the album, back the show. Watching is not contribution. Culture first. Generative, not extractive. This is what Sparkz is for.",
    url: `${BASE}/manifesto`,
    images: [{ url: OG, width: 1200, height: 630, alt: "The Sparkz Manifesto" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "The Sparkz Manifesto",
    description: "Generative, not extractive. Symbiotic, not parasitic.",
    images: [OG],
  },
  other: {
    "fc:miniapp": "true",
    "fc:frame": "vNext",
    "fc:frame:image": OG,
    "fc:frame:button:1": "Start a Hearth",
    "fc:frame:button:1:action": "link",
    "fc:frame:button:1:target": `${BASE}/start`,
    "fc:frame:button:2": "Read the manifesto",
    "fc:frame:button:2:action": "link",
    "fc:frame:button:2:target": `${BASE}/manifesto`,
  },
};

const PRINCIPLES = [
  {
    n: "I",
    headline: "Light a Hearth, grow it with sparks.",
    body: "Every community starts as culture. A creator, a groove, a thing people want more of. The Hearth is its home. Every show, drop and launch is a Spark that grows it. There is no finish line, only the next Spark.",
  },
  {
    n: "II",
    headline: "Back the album, back the show.",
    body: "When someone supports a Sparkz Hearth, they are backing the work - the catalog, the culture, the creativity. They are not buying exposure to anything. The moment that changes, the community breaks. Sparkz is designed to keep it that way.",
  },
  {
    n: "III",
    headline: "Contribution counts. Watching waits.",
    body: "The people who show up, help and share earn standing in the Hearth, and the public record shows who did the work. Standing comes from doing, never from buying in. This is the only model that does not corrupt the culture.",
  },
  {
    n: "IV",
    headline: "Culture before price.",
    body: "Community identity comes first. Every tool serves the culture - not the other way around. The moment a Hearth is designed around a price chart, the culture is already gone. ZAO guardrail: any Hearth that exists to pump something does not pass review.",
  },
  {
    n: "V",
    headline: "Attribution before extraction.",
    body: "Every fee flow must credit the contributor. The 0xSplits contract is not a payout mechanism - it is an attribution mechanism. Every split update is a ledger of who built what. The community pool is a recognition contract first, and a financial contract second.",
  },
  {
    n: "VI",
    headline: "Capability is not authority.",
    body: "ZOL can draft casts, propose splits, and detect cultural moments. ZOL cannot post, sign, or spend without a human. The AI advisor advises. The human decides. This is not a limitation - it is the only way to build a system that communities can trust.",
  },
  {
    n: "VII",
    headline: "Generative, not extractive. Symbiotic, not parasitic.",
    body: "Sparkz is not designed to extract value from culture. It is designed to let culture generate value for itself. Sparkz does well only when the community does. A dying community is a dying platform.",
  },
  {
    n: "VIII",
    headline: "Founder authority decays.",
    body: "Creator control decreases as the community matures. The creator launches, the community grows, and eventually the Hearth belongs more to the community than the creator. This is the goal. A Hearth that a creator controls forever has not achieved what Sparkz is for.",
  },
];

const WHAT_WE_ARE_NOT = [
  "A launchpad - the work is the point, not a launch",
  "A place where anyone can open a Hearth unchecked - ZAO-curated, self-serve goes through review",
  "An investment platform - a culture-backing tool, not a security",
  "A passive product - standing comes from taking part",
  "An autonomous system - ZOL advises; humans decide",
];

const SAY = [
  "Light a Hearth, grow it with sparks",
  "Back the album, back the show",
  "Back the work",
  "Access, not speculation",
  "Fees are set when the Hearth launches. Nothing is promised.",
  "Contribution, then points, then standing",
  "Generative, not extractive",
];

// Read per request: the drifting pictures leave out anybody the viewer blocked.
export const dynamic = "force-dynamic";

export default function ManifestoPage() {
  return (
    <main className="pg">
      <header className="mani-top">
        <h1>The Sparkz Manifesto</h1>
        <p>Generative, not extractive. Symbiotic, not parasitic.</p>
      </header>
      <HearthDrift across />

      <ol className="mani">
        {PRINCIPLES.map((p) => (
          <li key={p.n}>
            <h2>{p.headline}</h2>
            <p>{p.body}</p>
          </li>
        ))}
      </ol>

      <section className="pg-band">
        <h2 className="big">What Sparkz is not</h2>
        <ul className="plain">
          {WHAT_WE_ARE_NOT.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      </section>

      <section className="pg-band">
        <h2 className="big">Say it like this</h2>
        <ul className="plain lit">
          {SAY.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </section>

      <section className="pg-band">
        <h2 className="big">The first live Hearth</h2>
        <p className="pg-lead">
          Zoostr (ZABAL × Boostr) was the first live Hearth. Culture comes first:
          the community pulls, and every Spark grows it.
        </p>
        <p className="pg-go">
          <Link href="/explore" className="btn-spark">
            Explore Hearths
          </Link>
          <Link href="/c/zoostr">Zoostr&apos;s Hearth on Sparkz</Link>
          <Link href="/zao">The ZAO</Link>
        </p>
      </section>
    </main>
  );
}
