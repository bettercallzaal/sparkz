import type { Metadata } from "next";
import Link from "next/link";
import { canonicalOrigin } from "@/lib/origin";
import FeatureList from "../_components/FeatureList";
import {
  COMING,
  FEATURES,
  FEATURES_INTRO,
  MCP_TOOLS,
  MCP_URL,
  absolute,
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

// /features (ORD-1213): what is live today, what is coming, and how agents connect. The
// list lives in src/lib/features.ts; /features.md is the same data as plain markdown.
export default function FeaturesPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "Sparkz features",
    url: `${BASE}/features`,
    description: FEATURES_INTRO,
    isPartOf: { "@type": "WebSite", name: "Sparkz", url: BASE },
    mainEntity: {
      "@type": "ItemList",
      name: "Live today",
      itemListElement: FEATURES.map((f, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: f.title,
        description: f.body,
        url: absolute(f.links[0]?.href ?? "/features"),
      })),
    },
  };

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
      <link rel="describedby" href="/llms.txt" />
      <script
        type="application/ld+json"
        // JSON.stringify output from our own constants; "<" is escaped so no tag can close early.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <h1 className="text-3xl font-bold tracking-tight">Sparkz features</h1>
      <p className="mt-2 max-w-xl text-muted">{FEATURES_INTRO}</p>
      <p className="mt-2 text-sm text-muted">
        Plain text for agents: <a href="/features.md" className="text-accent hover:underline">features.md</a>
        {" and "}
        <a href="/llms.txt" className="text-accent hover:underline">llms.txt</a>.
      </p>

      <section className="mt-8" aria-labelledby="live">
        <h2 id="live" className="mb-4 text-sm font-medium uppercase tracking-wide text-muted">
          Live today
        </h2>
        <FeatureList features={FEATURES} />
      </section>

      <section className="mt-10" aria-labelledby="coming">
        <h2 id="coming" className="mb-4 text-sm font-medium uppercase tracking-wide text-muted">
          Coming
        </h2>
        <ul className="space-y-2">
          {COMING.map((c) => (
            <li key={c.title} className="text-sm">
              <span className="font-semibold">{c.title}</span>
              <span className="text-muted">: {c.body}</span>
            </li>
          ))}
        </ul>
      </section>

      <section id="for-agents" className="mt-10 scroll-mt-20" aria-labelledby="agents">
        <h2 id="agents" className="mb-2 text-sm font-medium uppercase tracking-wide text-muted">
          For agents
        </h2>
        <p className="text-sm">
          Sparkz has a public MCP server at <code className="font-mono">{MCP_URL}</code>. It speaks
          streamable HTTP, needs no key, and is read only. Add it to an MCP client:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-lg border border-border p-3 text-xs">
{`{
  "mcpServers": {
    "sparkz": { "type": "http", "url": "${MCP_URL}" }
  }
}`}
        </pre>
        <ul className="mt-3 space-y-1 text-sm">
          {MCP_TOOLS.map((t) => (
            <li key={t.name}>
              <code className="font-mono">{t.name}</code>
              <span className="text-muted">: {t.does}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-10 text-sm text-muted">
        Questions? See <Link href="/help" className="text-accent hover:underline">Help</Link>.
      </p>
    </main>
  );
}
