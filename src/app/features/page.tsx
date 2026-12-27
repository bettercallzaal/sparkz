import type { Metadata } from "next";
import Link from "next/link";
import { canonicalOrigin } from "@/lib/origin";
import FeatureList from "../_components/FeatureList";
import HearthDrift from "@/app/_components/HearthDrift";
import "../pages.css";
import "../words.css";
import {
  COMING,
  FEATURES,
  FEATURES_INTRO,
  MCP_TOOLS,
  MCP_URL,
} from "@/lib/features";

const BASE = canonicalOrigin();

export const metadata: Metadata = {
  title: "Features - Sparkz",
  description: FEATURES_INTRO,
  alternates: {
    canonical: `${BASE}/features`,
    types: { "text/markdown": `${BASE}/features.md` },
  },
};

// Read per request: the drifting pictures leave out anybody the viewer blocked.
export const dynamic = "force-dynamic";

// /features (ORD-1213): what is live today, what is coming, and how agents connect. The
// list lives in src/lib/features.ts; /features.md is the same data as plain markdown.
// Structured data is schema.org microdata on the markup itself (WebPage, ItemList), so no
// script is injected.
export default function FeaturesPage() {
  return (
    <main className="pg pg-top" itemScope itemType="https://schema.org/WebPage">
      <link rel="describedby" href="/llms.txt" />
      <h1 itemProp="name">Sparkz features</h1>
      <p itemProp="description" className="pg-lead">{FEATURES_INTRO}</p>
      <HearthDrift across />

      <section className="pg-band" aria-labelledby="live">
        <h2 id="live" className="big">Live today</h2>
        <FeatureList features={FEATURES} />
      </section>

      <section className="pg-band" aria-labelledby="coming">
        <h2 id="coming" className="big">Coming</h2>
        <ul className="tell">
          {COMING.map((c) => (
            <li key={c.title}>
              <h3>{c.title}</h3>
              <p>{c.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="for-agents" className="pg-band" aria-labelledby="agents">
        <h2 id="agents" className="big">For agents</h2>
        <p className="pg-lead">
          Sparkz has a public MCP server at <code className="font-mono">{MCP_URL}</code>. It speaks
          streamable HTTP, needs no key, and is read only. Add it to an MCP client:
        </p>
        <pre className="code font-mono">
{`{
  "mcpServers": {
    "sparkz": { "type": "http", "url": "${MCP_URL}" }
  }
}`}
        </pre>
        <ul className="plain">
          {MCP_TOOLS.map((t) => (
            <li key={t.name}>
              <code className="font-mono">{t.name}</code>: {t.does}
            </li>
          ))}
        </ul>
        <p className="pg-small">
          Plain text for agents: <a href="/features.md" className="pg-link">features.md</a>
          {" and "}
          <a href="/llms.txt" className="pg-link">llms.txt</a>.
        </p>
      </section>

      <p className="pg-small">
        Questions? See <Link href="/help" className="pg-link">Help</Link>.
      </p>
    </main>
  );
}
