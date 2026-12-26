import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { fakeClient } from "@/lib/db/fake-client";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { linkedBackerIds } from "./backer-ids";
import { publicBackerLabels, SUPPORTER } from "./public-backers";

// ORD-1710: a person's linked sign-ins are one backer for privacy.
const ACCOUNT = "66666666-6666-4666-8666-666666666666";
const WALLET = "0x" + "ab".repeat(20);
const identities = () => [
  { account_id: ACCOUNT, provider: "farcaster", subject: "42" },
  { account_id: ACCOUNT, provider: "wallet", subject: WALLET },
  { account_id: ACCOUNT, provider: "email", subject: "me@example.com" },
];
const EVERY = [`acct:${ACCOUNT}`, "fid:42", WALLET];

afterEach(() => setServiceClientForTests(null));

test("any one id leads to all of them; an unlinked id stands alone", async () => {
  setServiceClientForTests(fakeClient({ account_identities: identities() }));
  const linked = await linkedBackerIds([...EVERY, "fid:7", "@bob"]);
  for (const id of EVERY) assert.deepEqual([...linked.get(id)!].sort(), [...EVERY].sort());
  assert.deepEqual(linked.get("fid:7"), ["fid:7"]);
  assert.deepEqual(linked.get("@bob"), ["@bob"]);
});

test("private on one linked id is private on all, under one number", async () => {
  for (const on of EVERY) {
    setServiceClientForTests(
      fakeClient({ account_identities: identities(), backer_privacy: [{ backer_id: on, private: true, public_number: 4 }] }),
    );
    const labels = await publicBackerLabels(EVERY);
    assert.deepEqual(EVERY.map((id) => labels.get(id)), ["user #4", "user #4", "user #4"], `turned on from ${on}`);
  }
});

test("linked ids that hold two numbers show one", async () => {
  setServiceClientForTests(
    fakeClient({
      account_identities: identities(),
      backer_privacy: [
        { backer_id: "fid:42", private: true, public_number: 9 },
        { backer_id: WALLET, private: true, public_number: 5 },
      ],
    }),
  );
  const labels = await publicBackerLabels(["fid:42", WALLET]);
  assert.equal(labels.get("fid:42"), "user #5");
  assert.equal(labels.get(WALLET), "user #5");
});

test("a failed linked-id read shows a supporter", async () => {
  const base = fakeClient({ backer_privacy: [] });
  setServiceClientForTests({
    from(table: string) {
      if (table !== "account_identities") return base.from(table);
      const q = {
        select: () => q,
        in: () => q,
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: "down" } }).then(ok),
      };
      return q;
    },
  });
  const labels = await publicBackerLabels(["fid:42", "@bob"]);
  assert.equal(labels.get("fid:42"), SUPPORTER);
  assert.equal(labels.get("@bob"), SUPPORTER);
});
