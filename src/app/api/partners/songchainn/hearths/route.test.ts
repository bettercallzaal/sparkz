import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { PARTNER_TOKEN_HEADER } from "@/lib/partner-songchainn";

// Artist Hearths opened or adopted through the SONGCHAINN partner route sit under the
// songchainn Hearth (parent_hearth_id, migration 0020). Throwaway token, never a real one.
const TOKEN = "test-only-partner-token-0123456789abcdef";
let tables: FakeTables;

beforeEach(() => {
  process.env.SPARKZ_SONGCHAINN_TOKEN = TOKEN;
  tables = { hearths: [] };
  setServiceClientForTests(fakeClient(tables));
});
afterEach(() => {
  setServiceClientForTests(null);
  delete process.env.SPARKZ_SONGCHAINN_TOKEN;
});

function post(body: unknown) {
  const headers = new Headers({ "content-type": "application/json", "sec-fetch-site": "same-origin", [PARTNER_TOKEN_HEADER]: TOKEN });
  return new NextRequest("https://trysparkz.com/api/partners/songchainn/hearths", { method: "POST", headers, body: JSON.stringify(body) });
}
const artist = { artist_id: "7", name: "T-RAW", link: "https://songchainn.xyz/artist/7" };

test("a new artist Hearth is made under the songchainn Hearth", async () => {
  tables.hearths.push({ id: "sc", slug: "songchainn", metadata: {} });
  const { POST } = await import("./route");
  const res = await POST(post(artist));
  assert.equal(res.status, 201);
  const made = tables.hearths.find((h) => h.slug === "t-raw");
  assert.equal(made?.parent_hearth_id, "sc");
});

test("with no songchainn Hearth yet, the artist Hearth is still made, unparented", async () => {
  const { POST } = await import("./route");
  const res = await POST(post(artist));
  assert.equal(res.status, 201);
  assert.equal(tables.hearths.find((h) => h.slug === "t-raw")?.parent_hearth_id, null);
});

test("an adopted Hearth (matched by artist id) gets linked under songchainn, and is reused", async () => {
  tables.hearths.push(
    { id: "sc", slug: "songchainn", metadata: {} },
    { id: "iman", slug: "iman-afrikah", owner_wallet: null, bio: "x", metadata: { partner: "songchainn", songchainn_artist_id: "3" }, parent_hearth_id: null },
  );
  const { POST } = await import("./route");
  const res = await POST(post({ artist_id: "3", name: "IMan Afrikah", link: "https://songchainn.xyz/artist/3" }));
  assert.equal(res.status, 200);
  assert.equal(tables.hearths.length, 2, "no second Hearth");
  assert.equal(tables.hearths.find((h) => h.id === "iman")?.parent_hearth_id, "sc");
});

test("a Hearth that already has a parent is never moved", async () => {
  tables.hearths.push(
    { id: "sc", slug: "songchainn", metadata: {} },
    { id: "a", slug: "artist", bio: "x", metadata: { partner: "songchainn", songchainn_artist_id: "9" }, parent_hearth_id: "zao-music" },
  );
  const { POST } = await import("./route");
  await POST(post({ artist_id: "9", name: "Artist", link: "https://songchainn.xyz/artist/9" }));
  assert.equal(tables.hearths.find((h) => h.id === "a")?.parent_hearth_id, "zao-music");
});
