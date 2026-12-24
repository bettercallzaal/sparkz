import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMING, FEATURES, featuresMarkdown, llmsTxt } from "./features";

// ORD-1213 rules for the features list, /features, /features.md and /llms.txt.
const page = readFileSync(join(process.cwd(), "src", "app", "features", "page.tsx"), "utf8");
const data = readFileSync(join(process.cwd(), "src", "lib", "features.ts"), "utf8");
const all = [featuresMarkdown(), llmsTxt(), page, data].join("\n");

test("no raise, investment or percentage language", () => {
  assert.doesNotMatch(all, /\braise\b|\braising\b|invest|profit|\d+\s*%/i);
  assert.doesNotMatch(all, /buy\s+respect|sell\s+respect|respect\s+for\s+sale/i);
});

test("no unannounced product names, no Follow until it merges", () => {
  assert.doesNotMatch(all, /rewind/i);
  assert.doesNotMatch(all, /\bfollow(s|ing)?\b/i);
});

test("no em dashes or emojis", () => {
  assert.ok(!all.includes("—"));
  assert.doesNotMatch(all, /\p{Extended_Pictographic}/u);
});

test("Hats says only that it opens soon", () => {
  const hats = COMING.filter((c) => /hat/i.test(c.title + c.body));
  assert.deepEqual(hats, [{ title: "Hats", body: "Hats open soon." }]);
  assert.ok(!FEATURES.some((f) => /\bhats?\b/i.test(f.title + f.body)));
});

test("the bounty copy says who pays and does not promise an amount on every bounty", () => {
  // hearth-bounties.ts returns chain: null when the chain read fails, so no amount shows.
  const bounties = FEATURES.find((f) => f.id === "bounties");
  assert.ok(bounties);
  // Real money: CreateBountyForm.tsx sends ETH on Base from the owner's wallet, plus gas.
  assert.match(bounties.body, /pay the reward in ETH on Base from their own crypto wallet, plus a network fee/);
  assert.doesNotMatch(bounties.body, /amount shows/i);
});

test("the sign-in copy matches the app: the App Store iPhone app has no Apple, Google or GitHub", () => {
  // OtherSignIn.tsx: in the iPhone app the web buttons are hidden. The native Apple button is in
  // 1.0.2; the App Store still has 1.0.1.
  // The web ways are named plainly so nobody has to guess which account counts.
  const signIn = FEATURES.find((f) => f.id === "sign-in");
  assert.ok(signIn);
  assert.doesNotMatch(signIn.body, /Apple and GitHub buttons are hidden|Apple[^.]*\bhidden\b/i);
  for (const way of ["Farcaster", "crypto wallet", "Apple", "Google", "GitHub"]) assert.match(signIn.body, new RegExp(way));
  assert.match(signIn.body, /Apple, Google and GitHub sign-in are not in the App Store version of the iPhone app yet/);
});

test("every live feature has at least one link", () => {
  for (const f of FEATURES) assert.ok(f.links.length > 0, f.id);
});

test("llms.txt follows the llmstxt.org shape", () => {
  const lines = llmsTxt().split("\n");
  assert.match(lines[0], /^# Sparkz$/);
  assert.match(lines[2], /^> /);
  assert.ok(lines.includes("Base URL: https://trysparkz.com/"));
  assert.ok(lines.includes("- [Features](features.md): What works today, what is coming, and how agents connect"));
  // H2 sections only hold link lists.
  assert.ok(lines.filter((l) => l.startsWith("## ")).length >= 1);
});

test("features.md has one H1, the live and coming sections and the agents block", () => {
  const md = featuresMarkdown();
  assert.equal(md.match(/^# /gm)?.length, 1);
  for (const h of ["## Live today", "## Coming", "## For agents"]) assert.ok(md.includes(h), h);
  assert.ok(md.includes("https://trysparkz.com/mcp"));
  assert.ok(md.includes("`list_zao_projects`") && md.includes("`open_contribution_proof`"));
});

test("the MCP limits in features.md match the server's constants", () => {
  const md = featuresMarkdown();
  const server = readFileSync(join(process.cwd(), "src", "lib", "zao-mcp", "server.ts"), "utf8");
  assert.ok(md.includes("Limits:"));
  assert.match(server, /const RATE_LIMIT = 60;/);
  assert.match(server, /const RATE_WINDOW_MS = 60_000;/);
  assert.match(server, /const MAX_BODY_BYTES = 16 \* 1024;/);
  assert.ok(md.includes("60 requests a minute") && md.includes("16 KB"));
});

test("the MCP tools listed match the server's registry", () => {
  const registry = readFileSync(join(process.cwd(), "src", "lib", "zao-mcp", "registry.ts"), "utf8");
  const names = [...registry.matchAll(/name: "([a-z_]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(names, ["list_zao_projects", "open_contribution_proof"]);
});

test("the features page injects no raw HTML; structured data is microdata", () => {
  assert.doesNotMatch(page, /dangerouslySetInnerHTML/);
  assert.match(page, /schema\.org\/WebPage/);
});

test("Boost is listed as live, not coming", () => {
  assert.ok(FEATURES.some((f) => f.id === "boost"));
  assert.ok(!COMING.some((c) => /boost/i.test(c.title + c.body)));
});

test("no promise that every ZAO project already has a Hearth", () => {
  assert.doesNotMatch(all, /every (zao )?project gets/i);
});

test("llms.txt lists the public Hearths it is given, as absolute links", () => {
  const txt = llmsTxt([{ slug: "zao-music", name: "ZAO Music" }, { slug: "x", name: "A [b]" }]);
  assert.ok(txt.includes("## Hearths"));
  assert.ok(txt.includes("- [ZAO Music](https://trysparkz.com/c/zao-music)"));
  assert.ok(txt.includes("- [A b](https://trysparkz.com/c/x)"));
  assert.ok(!llmsTxt([]).includes("## Hearths"));
});

test("the llms.txt route reads the public Hearth list per request", () => {
  const route = readFileSync(join(process.cwd(), "src", "app", "llms.txt", "route.ts"), "utf8");
  assert.match(route, /loadPublicHearths/);
  assert.doesNotMatch(route, /force-static/);
});

test("/explore renders the Hearth list on the server", () => {
  const dir = join(process.cwd(), "src", "app", "explore");
  const pg = readFileSync(join(dir, "page.tsx"), "utf8");
  assert.doesNotMatch(pg, /"use client"/);
  assert.match(pg, /loadDirectory/);
  const client = readFileSync(join(dir, "ExploreClient.tsx"), "utf8");
  assert.doesNotMatch(client, /fetch\(/);
});
