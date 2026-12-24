import { test } from "node:test";
import assert from "node:assert/strict";
import { pickTopFive, TOP_FIVE } from "./showcase";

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
