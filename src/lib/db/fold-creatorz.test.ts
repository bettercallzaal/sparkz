import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { applyFold, liveDatabaseUrl } from "../../../scripts/lib/fold-creatorz.mjs";
import { CREATORZ_FOLD } from "../zao-seed";

const SCRIPT = fileURLToPath(new URL("../../../scripts/fold-zao-devz-into-creatorz.mjs", import.meta.url));

// Runs --apply with only the given variables, so no real database setting can reach it.
function runApply(env: Record<string, string>) {
  return spawnSync(process.execPath, ["--experimental-strip-types", SCRIPT, "--apply"], {
    env: { SystemRoot: process.env.SystemRoot ?? "", ...env } as unknown as NodeJS.ProcessEnv,
    encoding: "utf8",
    timeout: 30_000,
  });
}

test("--apply without SPARKZ_DATABASE_URL writes nothing, even with Supabase keys set", () => {
  const run = runApply({
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:9",
    SUPABASE_SERVICE_ROLE_KEY: "not-a-real-key",
  });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /requires SPARKZ_DATABASE_URL; nothing was written/);
  assert.doesNotMatch(run.stdout, /Supabase|Folded/);
});

test("the live database address must be set and on Neon", () => {
  assert.throws(() => liveDatabaseUrl({}), /requires SPARKZ_DATABASE_URL/);
  assert.throws(() => liveDatabaseUrl({ SPARKZ_DATABASE_URL: "postgresql://u:p@db.example.com/x" }), /Neon host/);
  assert.throws(() => liveDatabaseUrl({ SPARKZ_DATABASE_URL: "not a url" }), /Neon host/);
  const url = "postgresql://u:p@ep-a.us-east-1.aws.neon.tech/neondb";
  assert.equal(liveDatabaseUrl({ SPARKZ_DATABASE_URL: url }), url);
});

type HearthRow = { slug: string; name: string; bio: string };

// Stands in for the Neon tagged template over a one-table database.
function fakeSql(rows: HearthRow[], { ignoreUpdate = false } = {}) {
  return async (strings: TemplateStringsArray, ...values: string[]) => {
    const text = strings.join("?").trim();
    if (text.startsWith("SELECT")) return rows.filter((r) => r.slug === values[0]).map((r) => ({ ...r }));
    assert.match(text, /^UPDATE hearths SET name = \?, bio = \? WHERE slug = \? AND name = \?/);
    const [name, bio, slug, fromName] = values;
    const hit = ignoreUpdate ? [] : rows.filter((r) => r.slug === slug && r.name === fromName);
    for (const r of hit) Object.assign(r, { name, bio });
    return hit.map((r) => ({ slug: r.slug }));
  };
}

async function run(rows: HearthRow[], options?: { ignoreUpdate?: boolean }) {
  const lines: string[] = [];
  const ok = await applyFold(fakeSql(rows, options), CREATORZ_FOLD, (line: string) => lines.push(line));
  return { ok, out: lines.join("\n") };
}

const oldRow = () => ({ slug: "zao-devz", name: "ZAO DEVZ", bio: "The old bio." });

test("apply prints the count and old values before and after", async () => {
  const rows = [oldRow()];
  const { ok, out } = await run(rows);
  assert.equal(ok, true);
  assert.equal(rows[0].name, "ZAO CreatorZ");
  assert.match(out, /before: 1 row\(s\)[\s\S]*"name":"ZAO DEVZ","bio":"The old bio\."/);
  assert.match(out, /updated: 1 row\(s\)/);
  assert.match(out, /after: 1 row\(s\)[\s\S]*"name":"ZAO CreatorZ"/);
});

test("a second run changes nothing and still passes", async () => {
  const { ok, out } = await run([{ ...oldRow(), name: "ZAO CreatorZ" }]);
  assert.equal(ok, true);
  assert.match(out, /updated: 0 row\(s\)/);
});

test("apply fails when the row does not end up as ZAO CreatorZ", async () => {
  assert.equal((await run([])).ok, false);
  assert.equal((await run([{ ...oldRow(), name: "Something Else" }])).ok, false);
  assert.equal((await run([oldRow()], { ignoreUpdate: true })).ok, false);
});
