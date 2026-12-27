import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { emptyProjectsLine, pickTopFive, TOP_FIVE } from "./showcase";

const h = (slug: string, bio: string | null = `About ${slug}`) => ({ slug, bio });
const withPicture = (x: { slug: string }) => `/hearths/${x.slug}.png`;

test("the five are in Zaal's order", () => {
  assert.deepEqual(TOP_FIVE.map((e) => e.slug), ["wavewarz", "zao-fractal", "zabal", "zao-newsletter", "sparkz"]);
});

test("cards follow that order, not the input order, with ZABAL GAMEZ beside ZABAL", () => {
  const all = ["sparkz", "zabal-gamez", "zao-newsletter", "zabal", "zao-fractal", "wavewarz"].map((s) => h(s));
  const { projects, plain } = pickTopFive(all, withPicture);
  assert.deepEqual(projects.map((p) => p.hearth.slug), ["wavewarz", "zao-fractal", "zabal", "zao-newsletter", "sparkz"]);
  assert.equal(projects[2].companion?.slug, "zabal-gamez");
  assert.deepEqual(plain, []);
});

test("a missing Hearth or one with no story gets no card", () => {
  const { projects, plain } = pickTopFive([h("zabal"), h("zao-fractal", "  ")], withPicture);
  assert.deepEqual(projects.map((p) => p.hearth.slug), ["zabal"]);
  assert.equal(projects[0].companion, null);
  assert.deepEqual(plain, []);
});

test("a Hearth with no picture is named as text, never an empty card", () => {
  const { projects, plain } = pickTopFive([h("zao-fractal"), h("sparkz")], (x) => (x.slug === "sparkz" ? "/s.png" : null));
  assert.deepEqual(projects.map((p) => p.hearth.slug), ["sparkz"]);
  assert.deepEqual(plain.map((x) => x.slug), ["zao-fractal"]);
});

test("cards keep the top-five order and include a Hearth with no picture", () => {
  const all = ["sparkz", "zabal-gamez", "zao-newsletter", "zabal", "zao-fractal"].map((s) => h(s));
  const { cards } = pickTopFive(all, (x) => (x.slug === "zao-fractal" || x.slug === "zao-newsletter" ? null : `/${x.slug}.png`));
  assert.deepEqual(cards.map((c) => [c.hearth.slug, c.picture]), [
    ["zao-fractal", null],
    ["zabal", "/zabal.png"],
    ["zao-newsletter", null],
    ["sparkz", "/sparkz.png"],
  ]);
  assert.equal(cards[1].companion?.slug, "zabal-gamez");
  assert.ok(cards.every((c) => c.story.length > 0));
});

// Review of PR 668, 24 Dec 2026: a failed Hearth read must not read as "nothing here".
test("a failed read says it could not load, an empty list says check back", () => {
  assert.equal(emptyProjectsLine(true), "Projects could not load. Try again in a moment.");
  assert.equal(emptyProjectsLine(false), "Hearths are spinning up. Check back soon.");
  assert.notEqual(emptyProjectsLine(true), emptyProjectsLine(false));
});

test("the home page tells Showcase when the Hearth read failed", () => {
  const page = readFileSync(join(process.cwd(), "src", "app", "page.tsx"), "utf8");
  assert.match(page, /loadPublicHearthsResult\(/);
  assert.match(page, /unavailable=\{[^}]*status === "unavailable"\}/);
  const showcase = readFileSync(join(process.cwd(), "src", "app", "_components", "Showcase.tsx"), "utf8");
  assert.match(showcase, /emptyProjectsLine\(unavailable\)/);
});

// Same review: with no column rule a long feed row made the phone page wider than the
// screen and cut the List or Cards switch off. Both columns must be allowed to shrink.
test("the home grid has a column rule on phones and columns that can shrink", () => {
  const page = readFileSync(join(process.cwd(), "src", "app", "page.tsx"), "utf8");
  const grid = page.split("\n").find((l) => l.includes("max-w-5xl") && l.includes("grid"));
  assert.ok(grid, "the feed and projects grid is in the page");
  assert.match(grid, /\bgrid-cols-1\b/);
  assert.ok(grid.includes("lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"));
  assert.ok(!grid.includes("lg:grid-cols-[2fr_3fr]"));
});

test("a feed answer with no data is a failed load, not an endless loading line", () => {
  const strip = readFileSync(join(process.cwd(), "src", "app", "_components", "ActivityStrip.tsx"), "utf8");
  assert.match(strip, /if \(j\.ok && j\.data\) setData\(j\.data\);/);
});

test("Home shows the musicians in their one strip, and never round the fire", () => {
  const page = readFileSync(join(process.cwd(), "src", "app", "page.tsx"), "utf8");
  const strip = page.slice(page.indexOf('<section className="faces"'), page.indexOf('<div className="home-more">'));
  assert.match(strip, /Artists with a Hearth/);
  assert.match(strip, /href="\/explore\?music=1"[\s\S]*Listen/);
  assert.match(strip, /<FaceList artists=\{artists\} \/>/);
  assert.match(page, /const artists: Seat\[\] = lit\.map\(/);
  assert.match(page, /href=\{`\/c\/\$\{a\.slug\}`\}/);
  // The ring and the project list are drawn from the project list only.
  assert.match(page, /loadPublicHearthsResult\(undefined, hidden, isProjectHearth\)/);
  assert.match(page, /const seats = seatsRoundTheFire\(list\.hearths\.map\(/);
  assert.match(page, /<HearthRing seats=\{seats\} \/>/);
});
