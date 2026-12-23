// Fold ZAO DEVZ into ZAO Creatorz (Zaal, 15:37 Sat 12 Dec 2026, Agent orders ORD-2183).
// The live Hearth on slug zao-devz gets the name ZAO Creatorz and the new bio. Its slug,
// owner, backers, links and logo stay as they are, so nothing a backer holds moves.
//
// Production data change: run only on Zaal's go.
//   node --experimental-strip-types scripts/fold-zao-devz-into-creatorz.mjs
//       dry run (the default): prints the one update, needs no keys and no network.
//   node --env-file=.env.local --experimental-strip-types scripts/fold-zao-devz-into-creatorz.mjs --apply
//       writes it to the production Neon database (SPARKZ_DATABASE_URL, required, no fallback).
//       Prints the row count and values before and after, and exits 1 unless the row ends up
//       as ZAO Creatorz.
// Safe to re-run: it only touches the row while its name is still ZAO DEVZ.
// Undo: set name and bio back to the values printed under "before".

import { CREATORZ_FOLD } from "../src/lib/zao-seed.ts";
import { applyFold, liveDatabaseUrl } from "./lib/fold-creatorz.mjs";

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
  try {
    const url = liveDatabaseUrl(process.env);
    const { neon } = await import("@neondatabase/serverless");
    console.log("target: Neon (SPARKZ_DATABASE_URL)");
    if (await applyFold(neon(url), CREATORZ_FOLD, console.log)) {
      console.log(`OK: ${slug} is ${name}`);
    } else {
      console.error(`Fold failed: ${slug} is not ${name}.`);
      process.exitCode = 1;
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : "Fold failed.");
    process.exitCode = 1;
  }
}
