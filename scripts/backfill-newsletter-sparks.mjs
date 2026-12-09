// ORD-1999: add every past "Year of the ZABAL" edition on paragraph.com/@thezao to the
// ZAO Newsletter Hearth as an ended Spark (kind moment; title, date, link only).
//
//   node scripts/backfill-newsletter-sparks.mjs            dry run (default): reads Paragraph's
//                                                          public feed and prints what it would add.
//                                                          Touches no database, needs no env.
//   node --env-file=.env.local scripts/backfill-newsletter-sparks.mjs --apply --slug=<hearth-slug>
//                                                          writes. Run only on Zaal's go.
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
const { createClient } = await import("@supabase/supabase-js");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: hearth, error: hErr } = await db.from("hearths").select("id").eq("slug", slug).maybeSingle();
if (hErr || !hearth) {
  console.error(`No Hearth with slug ${slug}.`);
  process.exit(1);
}
const { data: have, error: sErr } = await db.from("sparks").select("link").eq("hearth_id", hearth.id);
if (sErr) {
  console.error("Could not read existing Sparks.");
  process.exit(1);
}
const known = new Set((have ?? []).map((r) => r.link));
const rows = editions.filter((e) => !known.has(e.link)).map((e) => ({ ...e, hearth_id: hearth.id }));
console.log(`${rows.length} new, ${editions.length - rows.length} already on the Hearth.`);
for (let i = 0; i < rows.length; i += 100) {
  const { error } = await db.from("sparks").insert(rows.slice(i, i + 100));
  if (error) {
    console.error(`Insert failed at row ${i}: ${error.message}`);
    process.exit(1);
  }
}
console.log("Done.");
