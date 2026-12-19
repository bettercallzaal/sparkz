// Fold ZAO DEVZ into ZAO Creatorz (Zaal, 15:37 Sat 12 Dec 2026, Agent orders ORD-2183).
// The live Hearth on slug zao-devz gets the name ZAO Creatorz and the new bio. Its slug,
// owner, backers, links and logo stay as they are, so nothing a backer holds moves.
//
// Production data change: run only on Zaal's go.
//   node --experimental-strip-types scripts/fold-zao-devz-into-creatorz.mjs
//       dry run (the default): prints the one update, needs no keys and no network.
//   node --env-file=.env.local --experimental-strip-types scripts/fold-zao-devz-into-creatorz.mjs --apply
//       writes it. Same targets as the seed: SPARKZ_DATABASE_URL (Neon), else Supabase.
// Safe to re-run: it only touches the row while its name is still ZAO DEVZ.
// Undo: set name back to ZAO DEVZ and the bio back to the old text in src/lib/zao-seed.ts history.

import { CREATORZ_FOLD } from "../src/lib/zao-seed.ts";

const APPLY = process.argv.includes("--apply");
const { slug, from_name, name, bio } = CREATORZ_FOLD;
const sql = `update hearths set name = '${name}', bio = <new bio> where slug = '${slug}' and name = '${from_name}'`;

if (!APPLY) {
  console.log("DRY RUN: nothing is written. Add --apply, only on Zaal's go. The one update:");
  console.log(`  ${sql}`);
  console.log(`  new bio: ${bio}`);
} else {
  await fold();
}

async function fold() {
  const neonUrl = process.env.SPARKZ_DATABASE_URL;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!neonUrl && (!url || !key)) {
    console.error(
      "Missing SPARKZ_DATABASE_URL (Neon), or NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (Supabase).",
    );
    process.exitCode = 1;
    return;
  }

  async function client() {
    if (neonUrl) {
      const { createQueryClient } = await import("../src/lib/db/query.ts");
      const { neonExec } = await import("../src/lib/db/neon.ts");
      console.log("target: Neon (SPARKZ_DATABASE_URL)");
      return createQueryClient(neonExec(neonUrl));
    }
    console.log("target: Supabase");
    return (await import("@supabase/supabase-js")).createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  const db = await client();
  const { data, error } = await db
    .from("hearths")
    .update({ name, bio })
    .eq("slug", slug)
    .eq("name", from_name)
    .select("slug, name");
  if (error) {
    console.error(`Fold failed for ${slug}:`, error.message);
    process.exitCode = 1;
    return;
  }
  console.log(
    data && data.length > 0
      ? `Folded: ${slug} is now ${name}`
      : `Kept ${slug}: missing, or already renamed`,
  );
}
