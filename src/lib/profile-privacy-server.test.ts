import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient, type FakeTables } from "@/lib/db/fake-client";
import { personLabels, viewerIds, visibleNicknames } from "./profile-privacy-server";

// Wallet-keyed people only, so no Farcaster read leaves the test.
const OWNER = "0x1111111111111111111111111111111111111111";
const FRIEND = "0x2222222222222222222222222222222222222222";
const STRANGER = "0x3333333333333333333333333333333333333333";
let tables: FakeTables;

beforeEach(() => {
  tables = {
    follows: [
      { follower_id: OWNER, followee_id: FRIEND },
      { follower_id: FRIEND, followee_id: OWNER },
      // A one-way follow is not a friend.
      { follower_id: STRANGER, followee_id: OWNER },
    ],
    user_blocks: [],
    profiles: [],
    wallet_visibility: [],
  };
  setServiceClientForTests(fakeClient(tables));
});

test("with no saved settings a wallet is hidden from everyone but its owner", async () => {
  for (const viewer of [null, FRIEND, STRANGER]) {
    const labels = await personLabels(viewer, [OWNER]);
    assert.equal(labels.get(OWNER), "a supporter");
    assert.equal(JSON.stringify([...labels.values()]).includes(OWNER.slice(2, 6)), false);
  }
  assert.equal((await personLabels(OWNER, [OWNER])).get(OWNER), "0x1111...1111");
});

test("a friends-only wallet is absent for a stranger and shown to a mutual follow", async () => {
  tables.profiles.push({ person_id: OWNER, nickname: null, visibility: "friends" });
  tables.wallet_visibility.push({ person_id: OWNER, address: OWNER, visibility: "friends" });
  const stranger = JSON.stringify([...(await personLabels(STRANGER, [OWNER])).values()]);
  assert.equal(stranger.includes("0x1111"), false);
  assert.equal(stranger.includes("a supporter"), true);
  const guest = JSON.stringify([...(await personLabels(null, [OWNER])).values()]);
  assert.equal(guest.includes("0x1111"), false);
  assert.equal((await personLabels(FRIEND, [OWNER])).get(OWNER), "0x1111...1111");
});

test("a public wallet on a private profile stays hidden", async () => {
  tables.profiles.push({ person_id: OWNER, nickname: null, visibility: "private" });
  tables.wallet_visibility.push({ person_id: OWNER, address: OWNER, visibility: "public" });
  assert.equal((await personLabels(FRIEND, [OWNER])).get(OWNER), "a supporter");
});

test("the nickname shows instead of the wallet when the profile is visible", async () => {
  tables.profiles.push({ person_id: OWNER, nickname: "Zed", visibility: "public" });
  tables.wallet_visibility.push({ person_id: OWNER, address: OWNER, visibility: "public" });
  assert.equal((await personLabels(STRANGER, [OWNER])).get(OWNER), "Zed");
  assert.equal((await personLabels(null, [OWNER])).get(OWNER), "Zed");
});

test("a block either way hides even a public profile", async () => {
  tables.profiles.push({ person_id: OWNER, nickname: "Zed", visibility: "public" });
  tables.user_blocks.push({ id: "b1", blocker_id: OWNER, blocked_id: STRANGER });
  assert.equal((await personLabels(STRANGER, [OWNER])).get(OWNER), "a supporter");
});

test("handles and emails keep the old public mask", async () => {
  const labels = await personLabels(null, ["@zaal", "someone@example.com"]);
  assert.equal(labels.get("@zaal"), "@zaal");
  assert.equal(labels.get("someone@example.com"), "a supporter");
});

test("with no profile row a public wallet shows, because a profile starts Public", async () => {
  tables.wallet_visibility.push({ person_id: OWNER, address: OWNER, visibility: "public" });
  assert.equal((await personLabels(STRANGER, [OWNER])).get(OWNER), "0x1111...1111");
});

test("a private backer is user #N in the owner's view too", async () => {
  tables.profiles.push({ person_id: OWNER, nickname: "Zed", visibility: "public" });
  tables.backer_privacy = [{ backer_id: OWNER, private: true, public_number: 9 }];
  assert.equal((await personLabels(FRIEND, [OWNER])).get(OWNER), "user #9");
});

test("owner view: private backer on a linked id covers the wallet backing too", async () => {
  const account = "44444444-4444-4444-8444-444444444444";
  tables.account_identities = [
    { account_id: account, provider: "wallet", subject: OWNER },
    { account_id: account, provider: "farcaster", subject: "7000" },
  ];
  tables.backer_privacy = [{ backer_id: "fid:7000", private: true, public_number: 4 }];
  assert.equal((await personLabels(FRIEND, [OWNER])).get(OWNER), "user #4");
});

// The client with every read of one table failing.
function failing(table: string) {
  const base = fakeClient(tables);
  setServiceClientForTests({
    from(t: string) {
      const q = base.from(t);
      if (t === table) q.then = (ok, fail) => Promise.resolve({ data: null, error: { message: "boom", code: "XX000" } }).then(ok, fail);
      return q;
    },
  });
}

for (const table of ["backer_privacy", "account_identities", "profiles", "wallet_visibility", "follows", "user_blocks"]) {
  test(`owner views name nobody when ${table} cannot be read`, async () => {
    tables.profiles.push({ person_id: OWNER, nickname: "Zed", visibility: "public" });
    tables.wallet_visibility.push({ person_id: OWNER, address: OWNER, visibility: "public" });
    assert.equal((await personLabels(STRANGER, [OWNER])).get(OWNER), "Zed");
    failing(table);
    assert.deepEqual([...(await personLabels(STRANGER, [OWNER, "@zaal"])).values()], ["a supporter", "a supporter"]);
  });
}

test("a viewer whose linked ids cannot be read is unknown, and sees no nickname or wallet", async () => {
  tables.profiles.push({ person_id: OWNER, nickname: "Zed", visibility: "public" });
  tables.wallet_visibility.push({ person_id: OWNER, address: OWNER, visibility: "public" });
  // Signed out is a different case: a public profile still shows.
  assert.equal((await visibleNicknames(null, [OWNER])).get(OWNER), "Zed");
  assert.equal((await visibleNicknames("unknown", [OWNER])).size, 0);
  assert.equal((await personLabels("unknown", [OWNER])).get(OWNER), "a supporter");

  // Without the nickname, the public wallet stays hidden from an unknown viewer too.
  tables.profiles[0].nickname = null;
  assert.equal((await personLabels(null, [OWNER])).get(OWNER), "0x1111...1111");
  assert.equal((await personLabels("unknown", [OWNER])).get(OWNER), "a supporter");

  const session = { fid: 7000 } as Parameters<typeof viewerIds>[0];
  assert.deepEqual(await viewerIds(session), ["fid:7000"]);
  failing("account_identities");
  assert.equal(await viewerIds(session), "unknown");
});
