import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement, Fragment, type ReactElement } from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as entryText from "@/lib/poidh/entry-text";

// The Bounties tab and /colabs say what happens to a visitor's money in plain words. Each
// changed line is listed here with the sentence it replaced, so putting an old one back fails.
// BountyView, HearthBountiesTab and /colabs are really rendered. CreateBountyForm shows
// nothing until the browser knows who is signed in, so its words are read from its source,
// comments left out.

type Line = { now: string; was: string };
type Props = Record<string, unknown>;
type Component = (props: Props) => ReactElement | Promise<ReactElement>;

const LINES: Record<"BountyView" | "HearthBountiesTab" | "CreateBountyForm" | "colabs", Line[]> = {
  BountyView: [
    {
      now: "The live details of this bounty could not be loaded right now.",
      was: "The live state of this bounty could not be read from Base right now.",
    },
  ],
  HearthBountiesTab: [
    {
      now: "The reward is held by poidh's bounty program, not by Sparkz.",
      was: "The reward is held by poidh's contract on Base, not by Sparkz.",
    },
  ],
  CreateBountyForm: [
    { now: "Sent. Waiting for it to be confirmed...", was: "Sent. Waiting for Base to confirm..." },
    {
      now: "The bounty is posted ({}) but Sparkz could not link it: {}. Use Retry linking; it will not send again.",
      was: "The bounty is on Base ({}) but Sparkz could not link it: {}. Use Retry linking; it will not send again.",
    },
    {
      now: "Your own Ethereum wallet confirms this and pays the reward plus a network fee. Use a regular wallet, not a smart-contract wallet.",
      was: "Your own wallet signs this and pays the reward plus gas. Use a regular wallet, not a smart-contract wallet.",
    },
    {
      now: "Not enough ETH on Base for the reward plus the network fee.",
      was: "Not enough ETH on Base for the reward plus gas.",
    },
  ],
  colabs: [
    {
      now: "The reward sits in poidh's bounty program, not with a person.",
      was: "The reward sits in poidh's contract, not with a person.",
    },
    {
      now: "A Hearth owner opens a bounty from the Hearth page. They confirm it in their own Ethereum wallet, and Sparkz never holds the reward or a key.",
      was: "A Hearth owner opens a bounty from the Hearth page. Their own wallet signs it on Base, and Sparkz never holds the reward or a key.",
    },
    {
      now: "Check first tests the bounty without sending it, so nothing is sent or spent until you confirm in your wallet.",
      was: "Check first runs the bounty as a dry run, so nothing is sent or spent until you sign.",
    },
    {
      now: "Each linked bounty is read live from the public record: its text, funding, funders, claims and vote state.",
      was: "Each linked bounty is read straight from Base: its text, funding, funders, claims and vote state.",
    },
    {
      now: "The page shows who receives each fee and exactly what will be sent, and tests it first without sending anything. The owner confirms in their own Ethereum wallet.",
      was: "The page shows every fee recipient and the exact call, and runs it as a dry run first. The owner's own wallet signs.",
    },
  ],
};

/** The one check every test here uses: what is wrong with this text, for these lines. */
function problems(text: string, lines: Line[]): string[] {
  return lines.flatMap(({ now, was }) => [
    ...(text.includes(now) ? [] : [`missing: ${now}`]),
    ...(text.includes(was) ? [`old wording: ${was}`] : []),
  ]);
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

/** Runs a .tsx file with the given imports. An import that is not listed throws. */
function load(path: string, imports: Record<string, unknown>) {
  const code = ts.transpileModule(source(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const all: Record<string, unknown> = { "react/jsx-runtime": jsxRuntime, ...imports };
  const mod = { exports: {} as Record<string, unknown> & { default: Component } };
  new Function("require", "module", "exports", code)(
    (name: string) => {
      if (!(name in all)) throw new Error(`${path} imports ${name}, which this test does not provide`);
      return all[name];
    },
    mod,
    mod.exports,
  );
  return mod.exports;
}

/** The words a visitor reads: tags removed, character codes turned back into characters. */
const visible = (el: ReactElement) =>
  squash(
    renderToStaticMarkup(el)
      .replace(/<[^>]+>/g, " ")
      .replace(/&#x27;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&"),
  );

/** Every string, template and piece of page text in a .tsx file, one per row. No comments. */
function sourceWords(path: string): string {
  const out: string[] = [];
  const walk = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node) || ts.isJsxText(node)) out.push(squash(node.text));
    else if (ts.isTemplateExpression(node)) {
      out.push(squash(node.head.text + node.templateSpans.map((s) => `{}${s.literal.text}`).join("")));
    }
    ts.forEachChild(node, walk);
  };
  walk(ts.createSourceFile(path, source(path), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX));
  return out.join("\n");
}

const bountyView = load("./_components/BountyView.tsx", {
  "@/lib/poidh/vote-state": { formatEth: String },
  "@/lib/poidh/abi": { POIDH_SITE: "https://poidh.xyz", CLAIMS_CAP: 500 },
});
const bountiesTab = load("./_components/HearthBountiesTab.tsx", {
  "@/lib/poidh/hearth-bounties": { loadBountiesTab: async () => ({ enabled: true, items: [] }) },
  "@/lib/poidh/abi": { CLAIMS_CAP: 500 },
  "@/lib/poidh/entry-text": entryText,
  "@/lib/poidh/vote-state": { formatEth: String },
  "../bounties.css": {},
  "./BountyReel": { default: () => null },
  "./BountyView": bountyView,
  "./CreateBountyForm": { default: () => null },
});
const colabs = load("./colabs/page.tsx", {
  "@/lib/songchainn-site": { SONGCHAINN_HEARTH: "/c/songchainn", SONGCHAINN_SITE: "https://example.com" },
  "@/lib/origin": { canonicalOrigin: () => "https://example.com" },
  "../pages.css": {},
  "../words.css": {},
  "next/link": { default: (p: Props) => createElement("a", p) },
});

const texts: Record<keyof typeof LINES, string> = {
  BountyView: visible(await bountyView.default({ bounty: null, txHash: "0xabc" })),
  HearthBountiesTab: visible(await bountiesTab.default({ hearthId: "h1", hearthName: "Test Hearth", ownerFid: null })),
  CreateBountyForm: sourceWords("./_components/CreateBountyForm.tsx"),
  colabs: visible(createElement(Fragment, null, await colabs.default({}))),
};
const places = Object.keys(LINES) as (keyof typeof LINES)[];

for (const place of places) {
  test(`${place} uses the plain wording and none of the old wording`, () => {
    assert.deepEqual(problems(texts[place], LINES[place]), []);
  });
}

test("red control: the same check rejects every old sentence", () => {
  assert.equal(places.flatMap((p) => LINES[p]).length, 11);
  for (const place of places) {
    for (const line of LINES[place]) {
      const both = [`missing: ${line.now}`, `old wording: ${line.was}`];
      // The old sentence alone, then the old sentence put back into the real text.
      assert.deepEqual(problems(line.was, [line]), both);
      assert.deepEqual(problems(texts[place].replaceAll(line.now, line.was), [line]), both);
      assert.deepEqual(problems(line.now, [line]), []);
    }
  }
});
