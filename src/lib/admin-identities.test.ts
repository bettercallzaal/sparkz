import { test } from "node:test";
import assert from "node:assert/strict";
import { isAdminAddress, isAdminFid } from "./admin-identities";

test("the admin FIDs are admins (Zaal, IMan)", () => {
  assert.equal(isAdminFid(19640), true);
  assert.equal(isAdminFid(1057869), true);
});

test("other FIDs are not", () => {
  for (const fid of [0, 1, 19641, 1057868, 1057870, -19640, -1057869, null, undefined]) {
    assert.equal(isAdminFid(fid), false, String(fid));
  }
});

test("zaal.eth's address is an admin, in any letter case", () => {
  assert.equal(isAdminAddress("0x7234c36A71ec237c2Ae7698e8916e0735001E9Af"), true);
  assert.equal(isAdminAddress("0x7234C36A71EC237C2AE7698E8916E0735001E9AF"), true);
});

test("IMan's wallet is an admin, in any letter case", () => {
  assert.equal(isAdminAddress("0xf73485a61856ab07ad57152151db3ab99df9a8ea"), true);
  assert.equal(isAdminAddress("0xF73485A61856AB07AD57152151DB3AB99DF9A8EA"), true);
});

test("other addresses are not", () => {
  for (const a of [
    "0x7234c36a71ec237c2ae7698e8916e0735001e9a0",
    "0x0000000000000000000000000000000000000000",
    "",
    null,
    undefined,
  ]) {
    assert.equal(isAdminAddress(a), false, String(a));
  }
});
