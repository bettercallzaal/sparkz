// ORD-1999: add every past "Year of the ZABAL" edition on paragraph.com/@thezao to the
// ZAO Newsletter Hearth as an ended Spark (kind moment; title, date, link only).
//
//   node scripts/backfill-newsletter-sparks.mjs            dry run (default): reads Paragraph's
//                                                          public feed and prints what it would add.
//                                                          Touches no database, needs no env.
//   node --env-file=.env.local scripts/backfill-newsletter-sparks.mjs --apply --slug=<hearth-slug>
//                                                          writes to the production Neon database
//                                                          (SPARKZ_DATABASE_URL, as in
//                                                          scripts/backfill-pr-records.mjs). Run only
//                                                          on Zaal's go, after migration 0027 is applied.
// Idempotent: a Spark whose link is already on the Hearth is skipped.

import { editionsFromItems, fetchAllPosts } from "./lib/paragraph-editions.mjs";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const slug = (args.find((a) => a.startsWith("--slug=")) ?? "").slice(7);

const editions = editionsFromItems(await fetchAllPosts());
console.log(`${apply ? "APPLY" : "DRY RUN"}: ${editions.length} editions found on paragraph.com/@thezao`);

if (!apply) {
  for (const e of editions) console.log(`${e.occurred_at.slice(0, 10)}  ${e.title}  ${e.link}`);
  console.log("Dry run: nothing written. Re-run with --apply --slug=<hearth-slug> on Zaal's go.");
  process.exit(0);
}

if (!slug) {
  console.error("--apply needs --slug=<hearth-slug>.");
  process.exit(1);
}

// Production runs on Neon (SPARKZ_DB=neon; README, docs/STACK.md), so write there and not
// to the older Supabase project.
const databaseUrl = process.env.SPARKZ_DATABASE_URL;
if (!databaseUrl) {
  console.error("--apply requires SPARKZ_DATABASE_URL; nothing was written.");
  process.exit(1);
}
let databaseHost = "";
try {
  databaseHost = new URL(databaseUrl).hostname;
} catch {
  // An unparseable URL leaves the host empty and fails the check below.
}
if (!databaseHost.endsWith(".neon.tech")) {
  console.error("SPARKZ_DATABASE_URL must point at a Neon host; nothing was written.");
  process.exit(1);
}
const { neon } = await import("@neondatabase/serverless");
const sql = neon(databaseUrl);

const hearths = await sql`SELECT id FROM hearths WHERE slug = ${slug} LIMIT 1`;
if (hearths.length === 0) {
  console.error(`No Hearth with slug ${slug}.`);
  process.exit(1);
}
const hearthId = hearths[0].id;
const have = await sql`SELECT link FROM sparks WHERE hearth_id = ${hearthId}`;
const known = new Set(have.map((r) => r.link));
const rows = editions.filter((e) => !known.has(e.link));
console.log(`${rows.length} new, ${editions.length - rows.length} already on the Hearth.`);
for (const [i, e] of rows.entries()) {
  try {
    await sql`INSERT INTO sparks (hearth_id, kind, status, title, link, occurred_at)
      VALUES (${hearthId}, ${e.kind}, ${e.status}, ${e.title}, ${e.link}, ${e.occurred_at})`;
  } catch (err) {
    console.error(`Insert failed at row ${i} (${e.link}): ${err instanceof Error ? err.message : "unknown error"}`);
    process.exit(1);
  }
}
console.log("Done.");
