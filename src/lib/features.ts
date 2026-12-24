import { CANONICAL_URL } from "@/lib/origin";

// The Sparkz features list, in one place (ORD-1213). The home page section, /features,
// /features.md and /llms.txt all read from here, so the page and its markdown twin never
// drift.
//
// Rule for this file: a feature is listed as live only when it is on main AND on
// trysparkz.com. Anything else goes under COMING or stays out. Checked 2 Dec 2026 against
// the code and the live site; the source for each line is in the comment above it.
// Plain words, short lines, inside the positioning rules in CLAUDE.md.

export type FeatureLink = { label: string; href: string };

export type Feature = {
  id: string;
  title: string;
  body: string;
  links: FeatureLink[];
};

export const MCP_URL = `${CANONICAL_URL}/mcp`;
export const X_SPACE_URL = "https://x.com/i/spaces/1rJbvKXkKLkAPQ";
export const APP_STORE_URL = "https://apps.apple.com/us/app/sparkz-app/id6833889320";
export const REPO_URL = "https://github.com/bettercallzaal/sparkz";
export const README_URL = `${REPO_URL}/blob/main/README.md`;
export const CONTRIBUTING_URL = `${REPO_URL}/blob/main/CONTRIBUTING.md`;
const RAW = "https://raw.githubusercontent.com/bettercallzaal/sparkz/main";

export const FEATURES: readonly Feature[] = [
  // #492 (src/app/_components/MyHome.tsx); live: / and /explore load with no session.
  {
    id: "guest-browsing",
    title: "Browse projects",
    body: "Look around public ZAO projects with no account. Sign in only when you want to do more.",
    links: [
      { label: "Browse projects", href: "/explore" },
      { label: "What each sign-in gets you", href: "/access" },
    ],
  },
  // src/app/c/[slug]/, src/app/explore/; live at /explore and /c/sparkz.
  {
    id: "hearths",
    title: "Hearths",
    body: "A Hearth is a project page: a home for the people who back a ZAO project, help it and show up for it.",
    links: [
      { label: "See the public Hearths", href: "/explore" },
      { label: "Sparkz's own Hearth", href: "/c/sparkz" },
    ],
  },
  // src/app/_components/OtherSignIn.tsx; live GET /api/auth/providers: apple and github on,
  // email off; Google is on for the website through googleWeb (lib/google-web.ts) even while
  // providers.google reads false. The iPhone app hides the web buttons. The App Store has
  // 1.0.1 (checked 23 Dec 2026), which has no native Apple button; that comes in 1.0.2 (#543).
  // Change this line when 1.0.2 is on the Store.
  {
    id: "sign-in",
    title: "Sign in your way",
    body: "On the web: sign in with Farcaster, a crypto wallet, Apple, Google or GitHub. Apple, Google and GitHub sign-in are not in the App Store version of the iPhone app yet.",
    links: [{ label: "Sign in", href: "/profile" }],
  },
  // src/app/api/boost/route.ts: any signed-in person can boost (ALPHA_LOCK is false in
  // src/lib/alpha-access.ts). One boost per backer per Hearth.
  {
    id: "boost",
    title: "Free boosts",
    body: "Boosting is free. Sign in, then tap Boost on a Hearth. One per Hearth, and nothing to pay.",
    links: [{ label: "How Boost works", href: "/help" }],
  },
  // src/app/_components/HearthBountiesTab.tsx, /colabs; live.
  {
    id: "bounties",
    title: "Bounties with poidh",
    body: "Every Hearth has a Bounties tab. Owners post open bounties and pay the reward in ETH on Base from their own crypto wallet, plus a network fee. Sparkz never holds the reward.",
    links: [{ label: "How bounties work", href: "/colabs" }],
  },
  // src/app/empire/, /colabs; live.
  {
    id: "empire-builder",
    title: "Empire Builder leaderboards",
    body: "Link a Hearth to an Empire and its live leaderboard shows on the Hearth page.",
    links: [{ label: "How it links", href: "/colabs" }],
  },
  // ios/ (bundle com.trysparkz.app, product name Sparkz). The App Store listing
  // still reads "Sparkz App" until Zaal renames it in App Store Connect on a new
  // version (ORD-1269, docs/TESTFLIGHT.md).
  {
    id: "iphone-app",
    title: "The iPhone app",
    body: "Sparkz on your phone, with the same Hearths as the web.",
    links: [{ label: "Get it on the App Store", href: APP_STORE_URL }],
  },
  // src/app/mcp/route.ts, src/lib/zao-mcp/registry.ts; probed live 2 Dec 2026.
  {
    id: "mcp",
    title: "An MCP endpoint for agents",
    body: "Agents can read the public ZAO projects and open contribution proofs. Read only.",
    links: [
      { label: "How to connect", href: "/features#for-agents" },
      { label: "llms.txt", href: "/llms.txt" },
    ],
  },
  // LICENSE, README.md, CONTRIBUTING.md on main.
  {
    id: "open-source",
    title: "Open source",
    body: "All the code is public. Any collective can fork it. Pull requests are welcome.",
    links: [
      { label: "README", href: README_URL },
      { label: "How to contribute", href: CONTRIBUTING_URL },
    ],
  },
  {
    id: "x-space",
    title: "Talk with us on X",
    body: "Hear the team walk through Sparkz in an X Space.",
    links: [{ label: "Join the X Space", href: X_SPACE_URL }],
  },
];

// Built or planned, not open on the live site yet.
export const COMING: readonly { title: string; body: string }[] = [
  // Live GET /api/auth/providers: email is off.
  { title: "Sign in with an email code", body: "Built, not switched on yet." },
  // CLAUDE.md: planned, not built yet.
  {
    title: "Credit for every merged pull request",
    body: "Each merged PR becomes a contribution record, credited through the Respect Game.",
  },
  { title: "Hats", body: "Hats open soon." },
];

export const MCP_TOOLS: readonly { name: string; does: string }[] = [
  { name: "list_zao_projects", does: "Lists the public ZAO projects on Sparkz, one line and a link each." },
  {
    name: "open_contribution_proof",
    does: "Opens one approved contribution receipt by its id and sha256, with its source link.",
  },
];

// What the MCP server will not do, so an agent does not have to find out by trial.
// Source: src/lib/zao-mcp/server.ts (RATE_LIMIT, RATE_WINDOW_MS, MAX_BODY_BYTES,
// originAllowed, sessionIdGenerator undefined) and src/lib/zao-mcp/projects.ts.
export const MCP_LIMITS_HEADING = "Limits:";
export const MCP_LIMITS: readonly string[] = [
  "Read only: there are no tools that write, boost or sign in.",
  "Stateless: each request stands alone, with no session id. Send JSON-RPC by POST.",
  "About 60 requests a minute per client IP, best effort. Over that, a 429 with retry-after 60.",
  "Request bodies up to 16 KB.",
  "Browser calls are accepted only from the Sparkz site itself, plus localhost and 127.0.0.1 for local development; agents that send no Origin header are fine.",
  "`list_zao_projects` gives each public Hearth's name, type, status, one-line description and link. There is no tool yet for one Hearth's Sparks, backers or full page.",
];

export const FEATURES_INTRO =
  "Browse ZAO projects on Sparkz, The ZAO's open-source home for them. Here is what works today, and what is coming.";

/** Absolute URL for a link, so the markdown reads the same wherever it is fetched. */
export function absolute(href: string): string {
  return href.startsWith("/") ? `${CANONICAL_URL}${href}` : href;
}

const MCP_CONFIG = `{
  "mcpServers": {
    "sparkz": { "type": "http", "url": "${MCP_URL}" }
  }
}`;

export function agentsMarkdown(): string {
  return [
    "## For agents",
    "",
    `Sparkz has a public MCP server at ${MCP_URL}. It speaks streamable HTTP, needs no key, and is read only.`,
    "",
    "Add it to an MCP client:",
    "",
    "```json",
    MCP_CONFIG,
    "```",
    "",
    "Tools:",
    "",
    ...MCP_TOOLS.map((t) => `- \`${t.name}\`: ${t.does}`),
    "",
    MCP_LIMITS_HEADING,
    "",
    ...MCP_LIMITS.map((l) => `- ${l}`),
  ].join("\n");
}

export function featuresMarkdown(): string {
  const live = FEATURES.flatMap((f) => [
    `### ${f.title}`,
    "",
    f.body,
    "",
    ...f.links.map((l) => `- [${l.label}](${absolute(l.href)})`),
    "",
  ]);
  const coming = COMING.map((c) => `- ${c.title}: ${c.body}`);
  return [
    "# Sparkz features",
    "",
    `> ${FEATURES_INTRO}`,
    "",
    "## Live today",
    "",
    ...live,
    "## Coming",
    "",
    ...coming,
    "",
    agentsMarkdown(),
    "",
  ].join("\n");
}

export interface LlmsHearth {
  slug: string;
  name: string;
}

// `hearths` is the public Hearth list (published only, from loadPublicHearths), passed in
// by the route so this list is never hard-coded and cannot go stale.
export function llmsTxt(hearths: readonly LlmsHearth[] = []): string {
  const hearthLines = hearths.length
    ? ["## Hearths", "", ...hearths.map((h) => `- [${h.name.replace(/[\[\]\s]+/g, " ").trim()}](${CANONICAL_URL}/c/${h.slug})`), ""]
    : [];
  return [
    "# Sparkz",
    "",
    "> Sparkz is where The ZAO's projects live, and where everyone who helps, person or agent, gets fair credit. Start with a spark, not a token. A Hearth is a project page on Sparkz: a home for the people who back a project, help it and show up for it.",
    "",
    `Base URL: ${CANONICAL_URL}/`,
    "",
    `Agents can read Sparkz through a read-only MCP server at ${MCP_URL}. See the features doc for how to connect.`,
    "",
    "## Docs",
    "",
    "- [Features](features.md): What works today, what is coming, and how agents connect",
    `- [README](${RAW}/README.md): What Sparkz is, why, and how to run it`,
    `- [How to contribute](${RAW}/CONTRIBUTING.md): How to help, with or without code`,
    "",
    ...hearthLines,
    "## Optional",
    "",
    "- [Explore Hearths](explore): The public Hearths on Sparkz",
    `- [Source code](${REPO_URL}): The full repository`,
    "",
  ].join("\n");
}
