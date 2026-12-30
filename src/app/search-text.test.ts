import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { after, test } from "node:test";
import { createElement, type ComponentType, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { BEFORE } from "./search-text-before";

// What a search engine reads (ORD-2608). Two neighbouring links with nothing but layout
// between them read as one word, such as "See the HearthsHow it works".

const APP = join(process.cwd(), "src", "app");
const TMP = mkdtempSync(join(APP, ".search-text-test-"));
after(() => rmSync(TMP, { recursive: true, force: true }));

// Rendered for real; every other component import becomes an empty one.
const REAL = new Set(["Showcase", "ProjectsView", "HearthRing", "SafePic", "Flame", "JoinTeamForm"]);
const HEARTHS = [
  { slug: "wavewarz", name: "WaveWarZ", bio: "Music battles." },
  { slug: "zao-fractal", name: "ZAO Fractal", bio: "Members meet." },
  { slug: "zabal", name: "ZABAL", bio: "Culture." },
  { slug: "zabal-gamez", name: "ZABAL GAMEZ", bio: "Games." },
  { slug: "zao-newsletter", name: "ZAO Newsletter", bio: "News." },
];
// Six is the fewest that shows the "Artists with a Hearth" row.
const ARTISTS = ["Ada", "Bo", "Cy", "Di", "Ed", "Flo"].map((name) => ({ slug: name.toLowerCase(), name, image: null }));
const STUBS: Record<string, string> = {
  "next/link": `import { createElement } from "react"; export default (p) => createElement("a", p);`,
  "next/font/local": `export default () => ({ variable: "" });`,
  "@/lib/public-hearths": `export const loadPublicHearthsResult = async () => ({ status: "ok", hearths: ${JSON.stringify(HEARTHS)} });`,
  "@/lib/hearth-logo": `export const hearthLogo = (h) => ["wavewarz", "zabal"].includes(h.slug) ? "/x.png" : null;`,
  "@/lib/torches": `export const loadLitHearths = async () => ${JSON.stringify(ARTISTS)};`,
  "@/lib/view-as": `export const useViewer = () => ({ ready: false, writesOpen: false });`,
  "@/lib/analytics-client": `export const trackEvent = () => {};`,
  "./toast": `export const useToast = () => () => {};`,
  "@/lib/blocks-viewer": `export const viewerBlockedOwners = async () => new Set();`,
  "@/lib/blocked-by-owner-viewer": `export const viewerOwnersWhoBlocked = async () => new Set();`,
  "@/lib/admin-settings": `export const publicTestflightUrl = async () => "https://example.com/beta";`,
};
let count = 0;

function write(source: string): string {
  const file = join(TMP, `m${count++}.mjs`);
  writeFileSync(file, source);
  return pathToFileURL(file).href;
}

function build(file: string): string {
  const js = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replace(/^import "[^"]+\.css";$/gm, "");
  return write(
    js.replace(/^import (.+) from "([^"]+)";$/gm, (line, names: string, from: string) => {
      const swap = (url: string) => `import ${names} from ${JSON.stringify(url)};`;
      if (STUBS[from]) return swap(write(STUBS[from]));
      if (!from.startsWith(".")) return line;
      const name = from.split("/").pop()!;
      if (REAL.has(name)) return swap(build(resolve(dirname(file), `${from}.tsx`)));
      const named = [...(names.match(/\{(.+)\}/)?.[1] ?? "").matchAll(/\w+/g)].map((m) => `export const ${m[0]} = "";`);
      // The two header calls to action sit side by side, so their stand-ins carry words.
      const words = name === "HeaderAuth" ? "Sign in" : name === "TryCta" ? "Try Sparkz" : null;
      const body = words ? `createElement("a", null, "${words}")` : "null";
      return swap(write(`import { createElement } from "react"; export default () => ${body}; ${named.join(" ")}`));
    }),
  );
}

// Places where two pieces of text touch with only inline tags between them, whatever the CSS
// makes of those tags. A block tag (p, li, h2, div...) already breaks the text, so it does not
// count.
function joinedWords(html: string): string[] {
  const inline = /^<\/?(a|b|button|img|input|label|small|span)\b/;
  const found: string[] = [];
  let last = "";
  let touching = false;
  for (const part of html.replace(/<(script|svg)\b[\s\S]*?<\/\1>/g, "").match(/<[^>]+>|[^<]+/g) ?? []) {
    if (part.startsWith("<")) {
      if (!inline.test(part)) last = "";
      touching = true;
    } else {
      if (touching && /\S$/.test(last) && /^\S/.test(part)) found.push(`${last}|${part}`);
      last = part;
      touching = false;
    }
  }
  return found;
}

// The checks. Today's page must pass them and the page from before the fix must fail them, so
// both go through these same functions.
const TITLE = "Sparkz: where The ZAO builds together";
const PLAIN = "Sparkz is where ZAO people turn an idea into a real project, together.";
const FEED_GAPS = [/<Stat n=\{projects\} [^\n]*\/>\}\{" "\}/, /\{n\}<\/span>\{" "\}/, /\{e\.label\.[^<]+<\/b>\{" "\}/];
type Tags = { search: string; openGraph: string; twitter: string };

const checkTitle = (text: string) => assert.equal(text, TITLE);
const checkDescription = (text: string) => assert.equal(text, PLAIN);
const checkWordsApart = (html: string) => assert.deepEqual(joinedWords(html), []);
const checkNotMemberOwned = (html: string) => assert.doesNotMatch(html, /member[\s-]?owned|owned by (its )?members/i);
const checkFeedGap = (source: string, gap: RegExp) => assert.match(source, gap);

test("the checker sees the fault Google showed", () => {
  assert.deepEqual(joinedWords("<a>See the Hearths</a><a>How it works</a>"), ["See the Hearths|How it works"]);
  assert.deepEqual(joinedWords("<a>See the Hearths</a> <a>How it works</a>"), []);
  assert.deepEqual(joinedWords("<p>One</p><p>Two</p>"), []);
  assert.deepEqual(joinedWords("<p><b>One.</b>Two</p>"), ["One.|Two"]);
  assert.deepEqual(joinedWords("<span>3</span><small>backers</small>"), ["3|backers"]);
  assert.deepEqual(joinedWords("<label>Name<input/></label><label>Wallet<input/></label>"), ["Name|Wallet"]);
});

test("search results and link previews all carry the one title", async () => {
  const { metadata } = await import(build(join(APP, "layout.tsx")));
  const now: Tags = {
    search: metadata.title.default,
    openGraph: metadata.openGraph.title,
    twitter: metadata.twitter.title,
  };
  for (const text of Object.values(now)) checkTitle(text);
  // A page with its own title still shows that title first.
  assert.equal(metadata.title.template, "%s - Sparkz");
});

test("the same check rejects each title from before the fix", () => {
  const before: Tags = BEFORE.titles;
  for (const text of Object.values(before)) {
    assert.throws(() => checkTitle(text), { code: "ERR_ASSERTION", actual: text });
  }
});

test("search results and link previews all carry the one plain description", async () => {
  const { metadata } = await import(build(join(APP, "layout.tsx")));
  const now: Tags = {
    search: metadata.description,
    openGraph: metadata.openGraph.description,
    twitter: metadata.twitter.description,
  };
  for (const text of Object.values(now)) checkDescription(text);
});

test("the same check rejects each description from before the fix", () => {
  const before: Tags = BEFORE.descriptions;
  for (const text of Object.values(before)) {
    assert.throws(() => checkDescription(text), { code: "ERR_ASSERTION", actual: text });
  }
});

test("neighbouring links on the home page read as separate words", async () => {
  const { default: Home } = await import(build(join(APP, "page.tsx")));
  const html = renderToStaticMarkup((await Home()) as ReactElement);
  checkWordsApart(html);
  assert.match(html, /How it works<\/a> <a[^>]*>Try the iOS beta/);
  assert.match(html, /Also: ZABAL GAMEZ/);
  assert.match(html, /Also in The ZAO:/);
  assert.match(html, /Artists with a Hearth/);
  assert.match(html, /gets fair credit\.<\/b> A Hearth is/);
  assert.match(html, /Crypto wallet address/);
});

test("neighbouring labels in the Help build Sparkz form read as separate words", async () => {
  const { default: Form } = await import(build(join(APP, "_components", "JoinTeamForm.tsx")));
  const props = { sparks: [{ slug: "sparkz", name: "Sparkz" }], source: "apply" };
  const html = renderToStaticMarkup(createElement(Form as ComponentType<typeof props>, props));
  checkWordsApart(html);
  assert.match(html, /Name \(required\).*Crypto wallet address.*Farcaster or X handle/);
});

test("the home page does not call Sparkz member-owned", async () => {
  const { default: Home } = await import(build(join(APP, "page.tsx")));
  const html = renderToStaticMarkup((await Home()) as ReactElement);
  checkNotMemberOwned(html);
  assert.match(html, /Open source\. It is part of The ZAO, and nobody rents you a login\./);
});

test("neighbouring links in the header read as separate words", async () => {
  const { default: Header } = await import(build(join(APP, "_components", "Header.tsx")));
  const html = renderToStaticMarkup(createElement(Header as ComponentType));
  assert.match(html, /How it works/);
  assert.match(html, /Try Sparkz/);
  checkWordsApart(html);
});

test("the live feed keeps its two counts, a number and its label, and a line and its time apart", () => {
  const src = readFileSync(join(APP, "_components", "ActivityStrip.tsx"), "utf8");
  for (const gap of FEED_GAPS) checkFeedGap(src, gap);
});

// The red controls: the real page from before the fix, through the same checks. The home page,
// headline, form and header ones name the exact words that ran together, so a check that stops
// seeing one of them fails here.
test("the same check rejects the home page from before the fix", () => {
  assert.throws(() => checkWordsApart(BEFORE.home), {
    code: "ERR_ASSERTION",
    actual: [
      "List|Cards",
      "WaveWarZ|Music battles.",
      "Music battles.|›",
      "ZABAL|The ZAO&#x27;s culture community, with ZABAL GAMEZ.",
      "The ZAO&#x27;s culture community, with ZABAL GAMEZ.|›",
      "›|Also: ZABAL GAMEZ",
      "Also in The ZAO:|ZAO Fractal",
      "ZAO Fractal|ZAO Newsletter",
      "WaveWarZ|Music battles.",
      "ZAO Fractal|ZAO Fractal",
      "ZAO Fractal|Members meet.",
      "ZABAL|The ZAO&#x27;s culture community, with ZABAL GAMEZ.",
      "The ZAO&#x27;s culture community, with ZABAL GAMEZ.|Also: ZABAL GAMEZ",
      "ZAO Newsletter|ZAO Newsletter",
      "ZAO Newsletter|News.",
      "How it works|Try the iOS beta",
    ],
  });
});

test("the same check rejects the line beside the headline from before the fix", () => {
  assert.throws(() => checkWordsApart(BEFORE.headline), {
    code: "ERR_ASSERTION",
    actual: [
      "Everyone who helps, person or agent, gets fair credit.|A Hearth is a project&#x27;s page: who helps, what it has done and what it needs.",
    ],
  });
});

test("the same check rejects the Help build Sparkz form from before the fix", () => {
  assert.throws(() => checkWordsApart(BEFORE.form), {
    code: "ERR_ASSERTION",
    actual: [
      "Name (required)|Crypto wallet address (starts with 0x)",
      "Crypto wallet address (starts with 0x)|Farcaster or X handle (optional)",
    ],
  });
});

test("the same check rejects the member-owned line from before the fix", () => {
  assert.throws(() => checkNotMemberOwned(BEFORE.home), { code: "ERR_ASSERTION", actual: BEFORE.home });
});

test("the same check rejects the header from before the fix", () => {
  assert.throws(() => checkWordsApart(BEFORE.header), {
    code: "ERR_ASSERTION",
    actual: [
      "Explore|Listen",
      "Listen|How it works",
      "How it works|Feedback",
      "Sign in|Try Sparkz",
    ],
  });
});

test("the same check rejects the live feed from before the fix", () => {
  for (const gap of FEED_GAPS) {
    assert.throws(() => checkFeedGap(BEFORE.feed, gap), { code: "ERR_ASSERTION", actual: BEFORE.feed });
  }
});
