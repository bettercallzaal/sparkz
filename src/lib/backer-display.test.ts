import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { backerProfiles, mayShowBacker, profileFor, looksPrivate, personKeys, type BackerProfileDeps } from "./backer-display";

const WALLET = "0x7234c36a71ec237c2ae7698e8916e0735001e9af";
const FC = { fid: 19640, username: "zaal", display: "Zaal", pfp: "https://img.example/p.png" };

function deps(over: Partial<BackerProfileDeps> = {}): BackerProfileDeps {
  return {
    readSettings: async () => new Map(),
    fcProfile: async (fid) => (fid === 19640 ? FC : null),
    ...over,
  };
}
const row = (id: string, backer_id: string, metadata: Record<string, unknown> = {}) => ({ id, backer_id, metadata });

test("a boost that says show_as_backer true shows; false does not", () => {
  assert.equal(mayShowBacker(row("1", "fid:19640", { show_as_backer: true }), undefined), true);
  assert.equal(mayShowBacker(row("1", "fid:19640", { show_as_backer: false }), undefined), false);
});

test("the person's saved choice beats the boost", () => {
  assert.equal(mayShowBacker(row("1", "fid:19640", { show_as_backer: true }), false), false);
  assert.equal(mayShowBacker(row("1", "fid:19640", { show_as_backer: false }), true), true);
});

test("an older boost with no choice shows only for a public Farcaster identity", () => {
  assert.equal(mayShowBacker(row("1", "fid:19640"), undefined), true);
  assert.equal(mayShowBacker(row("1", WALLET), undefined), false);
  assert.equal(mayShowBacker(row("1", "acct:abc"), undefined), false);
  assert.equal(mayShowBacker(row("1", "someone@example.com"), undefined), false);
});

test("a Farcaster backer shows display name, avatar and link", async () => {
  const m = await backerProfiles([row("r1", "fid:19640", { show_as_backer: true })], deps());
  assert.deepEqual(m.get("r1"), { name: "Zaal", avatar: "https://img.example/p.png", href: "https://farcaster.xyz/zaal", source: "farcaster" });
});

test("an opted-out backer stays a supporter, even from the person's saved choice", async () => {
  const m = await backerProfiles([row("r1", "fid:19640")], deps({ readSettings: async () => new Map([["fid:19640", false]]) }));
  assert.equal(m.has("r1"), false);
});

test("a wallet or account backer never gets a name, even opted in", async () => {
  const m = await backerProfiles(
    [row("a", WALLET, { show_as_backer: true }), row("b", "acct:x1", { show_as_backer: true })],
    deps({ readSettings: async () => new Map([[WALLET, true]]) }),
  );
  assert.equal(m.size, 0);
});

test("a failed settings read shows nobody (fails closed)", async () => {
  const m = await backerProfiles([row("r1", "fid:19640", { show_as_backer: true })], deps({ readSettings: async () => { throw new Error("down"); } }));
  assert.equal(m.size, 0);
});

test("a Farcaster node that is down leaves the backer a supporter", async () => {
  const m = await backerProfiles([row("r1", "fid:19640")], deps({ fcProfile: async () => null }));
  assert.equal(m.size, 0);
});

test("the unverified fc_username on the boost is never used", async () => {
  const m = await backerProfiles([row("r1", "fid:5", { fc_username: "faker" })], deps());
  assert.equal(m.size, 0);
});

test("a ZID profile wins over Farcaster and carries only name, avatar, link", () => {
  const p = profileFor({ name: "Zaal P", avatar: "https://zid.thezao.com/a.png", href: "https://zid.thezao.com/p/1" }, FC);
  assert.deepEqual(p, { name: "Zaal P", avatar: "https://zid.thezao.com/a.png", href: "https://zid.thezao.com/p/1", source: "zid" });
});

test("a name shaped like a wallet or an email is refused", () => {
  assert.equal(profileFor({ name: WALLET }, null), null);
  assert.equal(profileFor(null, { fid: 1, username: "a", display: WALLET, pfp: null })?.name, "@a");
  assert.equal(profileFor(null, { fid: 1, username: null, display: "me@example.com", pfp: null }), null);
  assert.equal(looksPrivate("vitalik.eth"), true);
  assert.equal(looksPrivate("Zaal Panthaki"), false);
});

test("an avatar or link that is not https is dropped", () => {
  const p = profileFor(null, { fid: 1, username: "a", display: "A", pfp: "javascript:alert(1)" });
  assert.equal(p?.avatar, null);
});

test("person keys cover FID, wallet and account", () => {
  assert.deepEqual(personKeys({ fid: 7, address: "0xAB", accountId: "q" } as never), ["fid:7", "0xab", "acct:q"]);
  assert.deepEqual(personKeys(null), []);
});

test("Hearth page: names load after the owner-block gate and fail through maskBacker", () => {
  const src = readFileSync(new URL("../app/c/[slug]/page.tsx", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("export default async function"));
  assert.ok(body.indexOf("hearthPageGate(hearth, viewer)") < body.indexOf("backerProfiles(backers)"));
  assert.ok(body.indexOf("if (!gate.visible) notFound()") < body.indexOf("backerProfiles(backers)"));
  assert.ok(src.includes("fallback={maskBacker(b.backer_id)}"));
});
