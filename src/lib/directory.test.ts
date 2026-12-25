import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDirectory, loadDirectory } from "./directory";
import { PUBLIC_REVIEW_FILTER } from "./sanitize";
import type { Hearth } from "./supabase/types";

const row = (id: string, owner: number) =>
  ({ id, slug: id, name: id.toUpperCase(), type: "oss", status: "spark", bio: null, owner_fid: owner, metadata: {}, economic_config: {}, created_at: "2026-01-01T00:00:00Z" }) as unknown as Hearth;

test("buildDirectory counts backers and drops blocked owners", () => {
  const now = Date.parse("2026-12-05T00:00:00Z");
  const items = buildDirectory(
    [row("a", 1), row("b", 2)],
    [{ hearth_id: "a", kind: "boost", backer_id: "x@y.z", created_at: "2026-12-04T00:00:00Z" }],
    [],
    new Set(["fid:2"]),
    now,
  );
  assert.deepEqual(items.map((i) => i.id), ["a"]);
  assert.equal(items[0].backers, 1);
  assert.equal(items[0].boosts, 1);
  assert.equal(items[0].newThisWeek, 1);
});

// A recording stand-in for the Supabase client: every query is a thenable chain that
// logs (table, method, args), so a test can prove which filters a loader applied.
function recordingClient(calls: { table: string; method: string; args: unknown[] }[]) {
  return {
    from(table: string) {
      const chain: Record<string, unknown> = {
        then: (res: (v: unknown) => unknown) => res({ data: [], error: null }),
      };
      for (const method of ["select", "or", "order", "eq"]) {
        chain[method] = (...args: unknown[]) => {
          calls.push({ table, method, args });
          return chain;
        };
      }
      return chain;
    },
  } as never;
}

test("loadDirectory applies PUBLIC_REVIEW_FILTER to the hearths read (no drafts or pending)", async () => {
  const calls: { table: string; method: string; args: unknown[] }[] = [];
  await loadDirectory(new Set(), recordingClient(calls));
  const or = calls.filter((c) => c.table === "hearths" && c.method === "or");
  assert.equal(or.length, 1);
  assert.deepEqual(or[0].args, [PUBLIC_REVIEW_FILTER]);
});

// A stand-in client that answers each table with a fixed { data, error }, the way supabase-js
// and the Neon builder answer: a failed read is an error in the answer, not a throw.
function answeringClient(answers: Record<string, { data: unknown; error: { message: string } | null }>) {
  return {
    from(table: string) {
      const chain: Record<string, unknown> = {
        then: (res: (v: unknown) => unknown) => res(answers[table] ?? { data: [], error: null }),
      };
      for (const method of ["select", "or", "order", "eq"]) chain[method] = () => chain;
      return chain;
    },
  } as never;
}

// sparkz 671 review, finding 2: a failed Hearths read came back as an empty list, so Explore
// said "No Hearths yet." The page says "The list did not load" only when this throws.
test("loadDirectory, failed read: throws, never an empty list", async () => {
  await assert.rejects(
    loadDirectory(new Set(), answeringClient({ hearths: { data: null, error: { message: "db down" } } })),
    /Hearths read failed: db down/,
  );
});

test("loadDirectory, truly empty: a read with no Hearths is an empty list, no throw", async () => {
  assert.deepEqual(await loadDirectory(new Set(), answeringClient({ hearths: { data: [], error: null } })), []);
});

test("loadDirectory, normal: the Hearths that were read are listed", async () => {
  const items = await loadDirectory(new Set(), answeringClient({ hearths: { data: [row("a", 1), row("b", 2)], error: null } }));
  assert.deepEqual(items.map((i) => i.id), ["a", "b"]);
});

test("music is true only for a Hearth with an allowlisted player in metadata.media", () => {
  const withMeta = (id: string, media: unknown) => ({ ...row(id, 1), metadata: media === undefined ? {} : { media } }) as unknown as Hearth;
  const card = { url: "https://example.com/a", kind: "card", title: "A" };
  const player = { url: "https://open.spotify.com/track/abc", kind: "player", provider: "spotify", embedUrl: "https://open.spotify.com/embed/track/abc", title: "Song" };
  const items = buildDirectory(
    [withMeta("p", [player]), withMeta("c", [card]), withMeta("n", undefined)],
    [], [], new Set(), Date.parse("2026-12-05T00:00:00Z"),
  );
  const by = Object.fromEntries(items.map((i) => [i.id, i.music]));
  assert.deepEqual(by, { p: true, c: false, n: false });
});

test("SONGCHAINN counts as music: its songs are read live, not stored in metadata.media", () => {
  const items = buildDirectory([{ ...row("songchainn", 1), slug: "songchainn" } as unknown as Hearth], [], [], new Set());
  assert.equal(items[0].music, true);
});

test("a Hearth under a listed parent is left to its parent's page, not Explore", () => {
  const child = (id: string, parent: string) => ({ ...row(id, 9), parent_hearth_id: parent }) as unknown as Hearth;
  const items = buildDirectory([row("songchainn", 1), child("sammie", "songchainn"), child("orphan", "gone")], [], [], new Set());
  // sammie sits under songchainn, which is listed; orphan's parent is not, so it stays.
  assert.deepEqual(items.map((i) => i.id), ["songchainn", "orphan"]);
});

// IMan, 13 Dec 2026: Explore drew "S" for SONGCHAINN although its picture was saved,
// because the list left the picture out.
test("buildDirectory carries each Hearth's picture, so Explore shows its logo", () => {
  const withMeta = (id: string, metadata: object) => ({ ...row(id, 1), metadata }) as unknown as Hearth;
  const items = buildDirectory(
    [
      withMeta("songchainn", { image: "https://x.test/icon.png" }),
      withMeta("zabal", { logo_uri: "https://x.test/z.png" }),
      withMeta("coc-concertz", {}),
      withMeta("plain", {}),
    ],
    [],
    [],
    new Set(),
  );
  assert.deepEqual(items.map((i) => i.image), ["https://x.test/icon.png", "https://x.test/z.png", "/hearths/coc-concertz.jpeg", null]);
});
