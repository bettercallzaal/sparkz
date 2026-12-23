import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import {
  PARTNER_TOKEN_HEADER,
  hasSongchainnToken,
  isSongchainnScoped,
  partnerHearthSchema,
  partnerSparkSchema,
  zaoMusicHearthSlug,
} from "./partner-songchainn";
import { ADMIN_TOKEN_HEADER, isAdmin, isAdminOrAgent, requireHearthOwner } from "./auth";

// Throwaway test values; never real credentials.
const TOKEN = "test-only-songchainn-partner-token-0123456789abcdef";
const KEY = "test-only-session-secret-0123456789abcdef";
const NO_DB = { NEXT_PUBLIC_SUPABASE_URL: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined };

async function env(vars: Record<string, string | undefined>, fn: () => unknown): Promise<void> {
  const before: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    before[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    await fn();
  } finally {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

const post = (path: string, headers: Record<string, string> = {}, body: unknown = {}) =>
  new NextRequest(`https://trysparkz.com${path}`, {
    method: "POST",
    headers: new Headers({ "content-type": "application/json", ...headers }),
    body: JSON.stringify(body),
  });

test("the partner token matches only when configured, long enough and exactly equal", async () => {
  await env({ SPARKZ_SONGCHAINN_TOKEN: TOKEN }, () => {
    assert.equal(hasSongchainnToken(post("/x", { [PARTNER_TOKEN_HEADER]: TOKEN })), true);
    for (const wrong of ["", TOKEN.slice(0, -1), `${TOKEN}x`, TOKEN.toUpperCase()]) {
      assert.equal(hasSongchainnToken(post("/x", { [PARTNER_TOKEN_HEADER]: wrong })), false, JSON.stringify(wrong));
    }
    // Sent in the agent/admin header instead: not accepted.
    assert.equal(hasSongchainnToken(post("/x", { [ADMIN_TOKEN_HEADER]: TOKEN })), false);
  });
  for (const unset of [undefined, "", "short-token"]) {
    await env({ SPARKZ_SONGCHAINN_TOKEN: unset }, () => {
      assert.equal(hasSongchainnToken(post("/x", { [PARTNER_TOKEN_HEADER]: unset ?? "" })), false, String(unset));
    });
  }
});

test("the partner token is not admin, not the agent, and not a Hearth owner", async () => {
  await env({ ...NO_DB, SPARKZ_SONGCHAINN_TOKEN: TOKEN, SPARKZ_SESSION_SECRET: KEY, SPARKZ_AGENT_TOKEN: undefined, SPARKZ_ADMIN_TOKEN: undefined }, async () => {
    const r = () => post("/api/empire/token-config", { [PARTNER_TOKEN_HEADER]: TOKEN });
    assert.equal(isAdmin(r()), false);
    assert.equal(isAdminOrAgent(r()), false);
    // No session: the owner gate answers 401 before any database call.
    assert.equal((await requireHearthOwner(r(), "any-id"))?.status, 401);
  });
});

test("partner routes refuse a missing or wrong token with 401 before the body or the database", async () => {
  const routes = [
    ["/api/partners/songchainn/hearths", () => import("@/app/api/partners/songchainn/hearths/route")],
    ["/api/partners/songchainn/sparks", () => import("@/app/api/partners/songchainn/sparks/route")],
  ] as const;
  await env({ ...NO_DB, SPARKZ_SONGCHAINN_TOKEN: TOKEN }, async () => {
    for (const [path, load] of routes) {
      const { POST } = await load();
      assert.equal((await POST(post(path))).status, 401, path);
      assert.equal((await POST(post(path, { [PARTNER_TOKEN_HEADER]: "nope" }))).status, 401, path);
    }
  });
});

test("only the songchainn Hearth and Hearths it opened are in scope", async () => {
  await env({ SPARKZ_SONGCHAINN_HEARTH_SLUG: undefined }, () => {
    assert.equal(isSongchainnScoped({ slug: "songchainn" }), true);
    assert.equal(isSongchainnScoped({ slug: "n3m3sis", metadata: { partner: "songchainn" } }), true);
    assert.equal(isSongchainnScoped({ slug: "zabal", metadata: {} }), false);
    assert.equal(isSongchainnScoped({ slug: "zoostr", metadata: { partner: "other" } }), false);
    assert.equal(isSongchainnScoped({ slug: "wavewarz-africa", metadata: null }), false);
  });
});

test("Hearth input: links go to songchainn.com, the wallet is lowercased, no extra fields", () => {
  const good = {
    artist_id: "a1b2-c3",
    name: "N3M3SIS",
    link: "https://songchainn.xyz/n3m3sis",
    owner_wallet: "0xABCDEF0123456789abcdef0123456789ABCDEF01",
  };
  const parsed = partnerHearthSchema.safeParse(good);
  assert.equal(parsed.success, true);
  assert.equal(parsed.success && parsed.data.owner_wallet, "0xabcdef0123456789abcdef0123456789abcdef01");
  assert.equal(parsed.success && parsed.data.link, "https://www.songchainn.com/n3m3sis"); // the old address is saved as the new one
  assert.equal(partnerHearthSchema.safeParse({ ...good, link: "https://songchainn.com/n3m3sis" }).success, true);
  assert.equal(partnerHearthSchema.safeParse({ ...good, link: "https://songchainn.com.evil.example/n3m3sis" }).success, false);
  assert.equal(partnerHearthSchema.safeParse({ ...good, link: "https://evil.example/songchainn.com" }).success, false);
  assert.equal(partnerHearthSchema.safeParse({ ...good, link: "http://songchainn.xyz/n3m3sis" }).success, false);
  assert.equal(partnerHearthSchema.safeParse({ ...good, owner_fid: 1 }).success, false);
  assert.equal(partnerHearthSchema.safeParse({ ...good, review: "approved" }).success, false);
});

test("Hearth input: the only collective is ZAO Music, named, never a Hearth id", () => {
  const good = { artist_id: "3", name: "IMan Afrikah", link: "https://songchainn.xyz/iman-afrikah" };
  const parsed = partnerHearthSchema.safeParse({ ...good, collective: "zao-music" });
  assert.equal(parsed.success, true);
  assert.equal(parsed.success && parsed.data.collective, "zao-music");
  assert.equal(partnerHearthSchema.safeParse(good).success, true);
  assert.equal(partnerHearthSchema.safeParse({ ...good, collective: "songchainn" }).success, false);
  assert.equal(partnerHearthSchema.safeParse({ ...good, collective: "zao" }).success, false);
  assert.equal(
    partnerHearthSchema.safeParse({ ...good, parent_hearth_id: "00000000-0000-0000-0000-000000000000" }).success,
    false,
  );
});

test("ZAO Music parent slug: zao-music unless the env names another", async () => {
  await env({ SPARKZ_ZAO_MUSIC_HEARTH_SLUG: undefined }, () => assert.equal(zaoMusicHearthSlug(), "zao-music"));
  await env({ SPARKZ_ZAO_MUSIC_HEARTH_SLUG: "zaomusic" }, () => assert.equal(zaoMusicHearthSlug(), "zaomusic"));
});

test("Spark input: moment, event or token only, songchainn.xyz links, no status or chain fields", () => {
  const good = {
    hearth_slug: "songchainn",
    external_id: "artist:a1b2",
    kind: "moment",
    title: "N3M3SIS joined SONGCHAINN",
    link: "https://www.songchainn.xyz/n3m3sis",
  };
  assert.equal(partnerSparkSchema.safeParse(good).success, true);
  for (const kind of ["nft", "bounty"]) {
    assert.equal(partnerSparkSchema.safeParse({ ...good, kind }).success, false, kind);
  }
  assert.equal(partnerSparkSchema.safeParse({ ...good, status: "planned" }).success, false);
  assert.equal(partnerSparkSchema.safeParse({ ...good, chain_ref: {} }).success, false);
  assert.equal(partnerSparkSchema.safeParse({ ...good, link: "https://songchainn.xyz.evil.example/" }).success, false);
});

test("Hearth input: a picture on the old address is saved on songchainn.com; other pictures are kept", () => {
  const good = { artist_id: "3", name: "IMan Afrikah", link: "https://songchainn.com/iman-afrikah" };
  for (const [image, saved] of [
    ["https://songchainn.xyz/a.png", "https://www.songchainn.com/a.png"],
    ["https://www.songchainn.xyz./a.png?v=2", "https://www.songchainn.com/a.png?v=2"],
    ["https://cdn.songchainn.xyz:8443/art/a.png", "https://www.songchainn.com/art/a.png"],
    ["https://songch%61inn.xyz/a.png", "https://www.songchainn.com/a.png"],
    ["https://images.example.com/a.png", "https://images.example.com/a.png"],
  ]) {
    const parsed = partnerHearthSchema.safeParse({ ...good, image });
    assert.equal(parsed.success && parsed.data.image, saved, image);
  }
  assert.equal(partnerHearthSchema.safeParse({ ...good, image: "http://songchainn.xyz/a.png" }).success, false);
});
