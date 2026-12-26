import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { fakeClient } from "@/lib/db/fake-client";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { publicBackerLabel, publicBackerLabels, SUPPORTER } from "./public-backers";

// ORD-1710, Zaal 10 Dec 2026: names by default, private is opt-in and shows "user #N".

test("label: a named backer with no setting shows @name", () => {
  assert.equal(publicBackerLabel("fid:5", undefined, "alice"), "@alice");
});

test("label: a private backer shows user #N, never the name", () => {
  assert.equal(publicBackerLabel("fid:5", { backer_id: "fid:5", private: true, public_number: 12 }, "alice"), "user #12");
});

test("label: a private backer with no number yet shows a supporter", () => {
  assert.equal(publicBackerLabel("fid:5", { backer_id: "fid:5", private: true, public_number: null }, "alice"), SUPPORTER);
});

test("label: setting turned off again shows the name", () => {
  assert.equal(publicBackerLabel("fid:5", { backer_id: "fid:5", private: false, public_number: 12 }, "alice"), "@alice");
});

test("label: wallets, emails and accounts with no name never show the raw id", () => {
  assert.equal(publicBackerLabel("0x" + "ab".repeat(20), undefined, null), SUPPORTER);
  assert.equal(publicBackerLabel("someone@example.com", undefined, null), SUPPORTER);
  assert.equal(publicBackerLabel("acct:aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", undefined, null), SUPPORTER);
  assert.equal(publicBackerLabel("fid:5", undefined, null), SUPPORTER);
});

test("label: a public @handle id still shows as given", () => {
  assert.equal(publicBackerLabel("@bob", undefined, null), "@bob");
});

let privacyReads = 0;

beforeEach(() => {
  process.env.HYPERSNAP_NODE_URL = "http://127.0.0.1:9"; // no node: names cannot be read
  process.env.HYPERSNAP_FALLBACK_URL = "off";
  privacyReads = 0;
});

afterEach(() => {
  setServiceClientForTests(null);
});

test("labels: private rows win and need no name lookup; others fall back without a node", async () => {
  const base = fakeClient({
    backer_privacy: [{ backer_id: "fid:7", private: true, public_number: 3 }],
    account_identities: [],
  });
  setServiceClientForTests({
    from(table: string) {
      if (table === "backer_privacy") privacyReads += 1;
      return base.from(table);
    },
  });
  const labels = await publicBackerLabels(["fid:7", "fid:8", "0x" + "cd".repeat(20), "fid:7"]);
  assert.equal(privacyReads, 1);
  assert.equal(labels.get("fid:7"), "user #3");
  assert.equal(labels.get("fid:8"), SUPPORTER); // no node, so no name: never the FID
  assert.equal(labels.get("0x" + "cd".repeat(20)), SUPPORTER);
});

test("labels: a failed privacy read shows everyone as a supporter (fail closed)", async () => {
  const base = fakeClient({ account_identities: [] });
  setServiceClientForTests({
    from(table: string) {
      if (table !== "backer_privacy") return base.from(table);
      return { select() { return { in: async () => ({ data: null, error: { message: "down" } }) }; } };
    },
  });
  const labels = await publicBackerLabels(["fid:7", "@bob"]);
  assert.equal(labels.get("fid:7"), SUPPORTER);
  assert.equal(labels.get("@bob"), SUPPORTER);
});

test("label: a nickname comes before the Farcaster name, and private backer beats both", () => {
  assert.equal(publicBackerLabel("fid:5", undefined, "alice", "Ali"), "Ali");
  assert.equal(publicBackerLabel("fid:5", { backer_id: "fid:5", private: true, public_number: 4 }, "alice", "Ali"), "user #4");
});

test("labels: a nickname follows the viewer's rights and never brings a wallet", async () => {
  const wallet = "0x" + "cd".repeat(20);
  const friend = "0x" + "ef".repeat(20);
  setServiceClientForTests(
    fakeClient({
      backer_privacy: [],
      account_identities: [],
      profiles: [{ person_id: wallet, nickname: "Zed", visibility: "friends" }],
      wallet_visibility: [{ person_id: wallet, address: wallet, visibility: "public" }],
      follows: [
        { follower_id: wallet, followee_id: friend },
        { follower_id: friend, followee_id: wallet },
      ],
      user_blocks: [],
    }),
  );
  assert.equal((await publicBackerLabels([wallet])).get(wallet), SUPPORTER);
  assert.equal((await publicBackerLabels([wallet], friend)).get(wallet), "Zed");
});
