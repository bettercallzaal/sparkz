import { test } from "node:test";
import assert from "node:assert/strict";
import { editionToSpark, editionsFromItems } from "../../scripts/lib/paragraph-editions.mjs";

const item = (title: string, slug: string, at: number) => ({ title, slug, publishedAt: String(at) });

test("an edition becomes an ended moment with link and date only", () => {
  const s = editionToSpark(item("Year of the ZABAL - Day 342", "year-of-the-zabal-day-342", 1796766686925));
  assert.deepEqual(s, {
    kind: "moment",
    status: "ended",
    title: "Year of the ZABAL - Day 342",
    link: "https://paragraph.com/@thezao/year-of-the-zabal-day-342",
    occurred_at: "2026-12-08T21:51:26.925Z",
  });
});

test("other posts are skipped, editions are de-duplicated and sorted oldest first", () => {
  const out = editionsFromItems([
    item("Year of the ZABAL - Day 2", "d2", 2000),
    item("Some other post", "x", 1500),
    item("Year of the ZABAL - Day 1", "d1", 1000),
    item("Year of the ZABAL - Day 1", "d1", 1000),
  ]);
  assert.deepEqual(out.map((s: { link: string }) => s.link.split("/").pop()), ["d1", "d2"]);
});
