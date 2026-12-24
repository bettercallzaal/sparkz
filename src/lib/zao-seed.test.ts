import { test } from "node:test";
import assert from "node:assert/strict";
import { CREATORZ_FOLD, creatorzName, OWNER_BACKFILL, ZAO_HEARTHS } from "./zao-seed";
import { ADMIN_FIDS } from "./admin-identities";
import { ALPHA_FIDS } from "./alpha-access";

test("seed slugs are unique", () => {
  const slugs = ZAO_HEARTHS.map((h) => h.slug);
  assert.equal(new Set(slugs).size, slugs.length);
});

test("every seeded and backfilled owner is a listed admin or alpha tester", () => {
  for (const o of [...ZAO_HEARTHS, ...OWNER_BACKFILL]) {
    assert.ok(ADMIN_FIDS.has(o.owner_fid) || ALPHA_FIDS.has(o.owner_fid), o.slug);
  }
});

test("Zaal owns the four live Hearths that had no owner", () => {
  assert.deepEqual(
    OWNER_BACKFILL.map((b) => b.slug).sort(),
    ["coc-concertz", "sparkz", "zabal", "zabal-gamez"],
  );
  assert.ok(OWNER_BACKFILL.every((b) => ADMIN_FIDS.has(b.owner_fid)));
});

test("IMan owns his own Hearth", () => {
  const iman = ZAO_HEARTHS.find((h) => h.slug === "iman-afrikah");
  assert.ok(iman && ALPHA_FIDS.has(iman.owner_fid));
});

test("ZAO CreatorZ is one Hearth on the live zao-devz slug, with no separate ZAO Builders", () => {
  assert.equal(ZAO_HEARTHS.filter((h) => h.slug === "zao-builders").length, 0);
  assert.equal(ZAO_HEARTHS.filter((h) => /builders|devz/i.test(h.name)).length, 0);
  const creatorz = ZAO_HEARTHS.filter((h) => h.name === "ZAO CreatorZ");
  assert.equal(creatorz.length, 1);
  assert.equal(creatorz[0].slug, "zao-devz");
});

test("the fold renames only the old-named zao-devz row, to what the seed holds", () => {
  const creatorz = ZAO_HEARTHS.find((h) => h.slug === CREATORZ_FOLD.slug);
  assert.ok(creatorz);
  assert.equal(CREATORZ_FOLD.from_name, "ZAO DEVZ");
  assert.equal(CREATORZ_FOLD.name, creatorz.name);
  assert.equal(CREATORZ_FOLD.bio, creatorz.bio);
});

test("the zao-devz card takes its name from the live row, before and after the fold", () => {
  const other = { slug: "zabal", name: "ZABAL" };
  assert.equal(creatorzName([other, { slug: "zao-devz", name: "ZAO DEVZ" }]), "ZAO DEVZ");
  assert.equal(creatorzName([other, { slug: "zao-devz", name: "ZAO CreatorZ" }]), "ZAO CreatorZ");
});

test("with no readable zao-devz row the card does not claim the new name", () => {
  assert.equal(creatorzName([]), "ZAO DEVZ");
});
