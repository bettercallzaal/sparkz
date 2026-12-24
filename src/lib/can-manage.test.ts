import { test } from "node:test";
import assert from "node:assert/strict";
import { canManageHearth, ownsHearth } from "./can-manage";

test("the owner may manage their Hearth", () => {
  assert.equal(canManageHearth({ admin: false, fid: 1057869 }, 1057869), true);
});

test("an admin may manage any Hearth, owned or not", () => {
  assert.equal(canManageHearth({ admin: true, fid: 19640 }, 1057869), true);
  assert.equal(canManageHearth({ admin: true, fid: 19640 }, null), true);
});

test("a signed-out visitor, another signed-in user, or anyone on an ownerless Hearth may not", () => {
  assert.equal(canManageHearth({ admin: false, fid: null }, 19640), false);
  assert.equal(canManageHearth({ admin: false, fid: 424242 }, 19640), false);
  assert.equal(canManageHearth({ admin: false, fid: 424242 }, null), false);
  assert.equal(canManageHearth({ admin: false, fid: null }, null), false);
});

const WALLET = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01";

test("a wallet owner may manage their Hearth with no Farcaster, in any letter case", () => {
  assert.equal(canManageHearth({ admin: false, fid: null, address: WALLET.toLowerCase() }, null, WALLET), true);
  assert.equal(canManageHearth({ admin: false, fid: null, address: WALLET }, null, WALLET.toLowerCase()), true);
  // A FID owner keeps working when the Hearth also has a wallet.
  assert.equal(canManageHearth({ admin: false, fid: 1057869, address: null }, 1057869, WALLET), true);
});

test("another wallet, or a wallet on a Hearth with no owner wallet, may not", () => {
  const other = "0x1111111111111111111111111111111111111111";
  assert.equal(canManageHearth({ admin: false, fid: null, address: other }, null, WALLET), false);
  assert.equal(canManageHearth({ admin: false, fid: null, address: WALLET }, 19640, null), false);
  assert.equal(canManageHearth({ admin: false, fid: null, address: "" }, null, ""), false);
  assert.equal(canManageHearth({ admin: false, fid: null, address: null }, null, WALLET), false);
});

test("ownsHearth compares a string owner_fid as a number and refuses a missing viewer", () => {
  assert.equal(ownsHearth({ fid: 42 }, "42"), true);
  assert.equal(ownsHearth(null, 42, WALLET), false);
});
