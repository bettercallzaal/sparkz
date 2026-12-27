import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { after, test } from "node:test";
import { createElement, type ComponentType, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

// What a search engine reads (ORD-2608). Google showed two neighbouring home page links as
// one word, "See the HearthsHow it works", because nothing but layout kept them apart.

const APP = join(process.cwd(), "src", "app");
const TMP = mkdtempSync(join(APP, ".search-text-test-"));
after(() => rmSync(TMP, { recursive: true, force: true }));

// Rendered for real; every other component import becomes an empty one.
const REAL = new Set(["Showcase", "ProjectsView"]);
const HEARTHS = [
  { slug: "wavewarz", name: "WaveWarZ", bio: "Music battles." },
  { slug: "zao-fractal", name: "ZAO Fractal", bio: "Members meet." },
  { slug: "zabal", name: "ZABAL", bio: "Culture." },
  { slug: "zabal-gamez", name: "ZABAL GAMEZ", bio: "Games." },
  { slug: "zao-newsletter", name: "ZAO Newsletter", bio: "News." },
];
const STUBS: Record<string, string> = {
  "next/link": `import { createElement } from "react"; export default (p) => createElement("a", p);`,
  "next/font/local": `export default () => ({ variable: "" });`,
  "@/lib/public-hearths": `export const loadPublicHearthsResult = async () => ({ status: "ok", hearths: ${JSON.stringify(HEARTHS)} });`,
  "@/lib/hearth-logo": `export const hearthLogo = (h) => ["wavewarz", "zabal"].includes(h.slug) ? "/x.png" : null;`,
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

// Places where two pieces of text touch with only a link, button or span tag between them.
// A block tag (p, li, h2, div...) already breaks the text, so it does not count.
function joinedWords(html: string): string[] {
  const inline = /^<\/?(a|button|span)\b/;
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

test("the checker sees the fault Google showed", () => {
  assert.deepEqual(joinedWords("<a>See the Hearths</a><a>How it works</a>"), ["See the Hearths|How it works"]);
  assert.deepEqual(joinedWords("<a>See the Hearths</a> <a>How it works</a>"), []);
  assert.deepEqual(joinedWords("<p>One</p><p>Two</p>"), []);
});

test("search results and link previews all carry the one plain description", async () => {
  const { metadata } = await import(build(join(APP, "layout.tsx")));
  const plain =
    "Sparkz is where ZAO people turn an idea into a real project, together.";
  assert.equal(metadata.description, plain);
  assert.equal(metadata.openGraph.description, plain);
  assert.equal(metadata.twitter.description, plain);
});

test("neighbouring links on the home page read as separate words", async () => {
  const { default: Home } = await import(build(join(APP, "page.tsx")));
  const html = renderToStaticMarkup((await Home()) as ReactElement);
  assert.match(html, /How it works<\/a> <a[^>]*>Try the iOS beta/);
  assert.match(html, /Also: ZABAL GAMEZ/);
  assert.match(html, /Also in The ZAO:/);
  assert.deepEqual(joinedWords(html), []);
});

test("neighbouring links in the header read as separate words", async () => {
  const { default: Header } = await import(build(join(APP, "_components", "Header.tsx")));
  const html = renderToStaticMarkup(createElement(Header as ComponentType));
  assert.match(html, /How it works/);
  assert.match(html, /Try Sparkz/);
  assert.deepEqual(joinedWords(html), []);
});

test("the live feed keeps a number apart from its label, and a label from its time", () => {
  const src = readFileSync(join(APP, "_components", "ActivityStrip.tsx"), "utf8");
  assert.match(src, /\{n\}<\/span>\{" "\}/);
  assert.match(src, /\{e\.label\}<\/span>\{" "\}/);
});
