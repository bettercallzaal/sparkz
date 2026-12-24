// The write half of scripts/fold-zao-devz-into-creatorz.mjs, kept apart so it can be tested
// without a database. `sql` is the Neon tagged template; `fold` is CREATORZ_FOLD.

/** The live database address. Production runs on Neon; there is no fallback. */
export function liveDatabaseUrl(env) {
  const url = env.SPARKZ_DATABASE_URL;
  if (!url) throw new Error("--apply requires SPARKZ_DATABASE_URL; nothing was written.");
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    // An unparseable URL leaves the host empty and fails the check below.
  }
  if (!host.endsWith(".neon.tech")) {
    throw new Error("SPARKZ_DATABASE_URL must point at a Neon host; nothing was written.");
  }
  return url;
}

/**
 * Renames the row, printing how many rows carry the slug and their values before and after,
 * so the change can be undone. True only if the one row ends up with the new name.
 */
export async function applyFold(sql, fold, log) {
  const { slug, from_name, name, bio } = fold;
  const read = () => sql`SELECT slug, name, bio FROM hearths WHERE slug = ${slug}`;
  const show = (label, rows) => {
    log(`${label}: ${rows.length} row(s) with slug ${slug}`);
    for (const r of rows) log(`  ${JSON.stringify({ slug: r.slug, name: r.name, bio: r.bio })}`);
  };

  show("before", await read());
  const updated =
    await sql`UPDATE hearths SET name = ${name}, bio = ${bio} WHERE slug = ${slug} AND name = ${from_name} RETURNING slug`;
  log(`updated: ${updated.length} row(s)`);
  const after = await read();
  show("after", after);
  return after.length === 1 && after[0].name === name;
}
