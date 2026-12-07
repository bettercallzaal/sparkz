import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { verifyMessage } from "viem";
import { DISCORD_ID, LINK_CODE, discordLinkMessage, linkReply } from "./discord-link";

test("only real Discord ids and plain codes are accepted", () => {
  assert.ok(DISCORD_ID.test("214921134477541377"));
  assert.ok(!DISCORD_ID.test("12345"));
  assert.ok(!DISCORD_ID.test("2149211344775413770000"));
  assert.ok(LINK_CODE.test("aB3dE6gH9k"));
  assert.ok(!LINK_CODE.test("short"));
  assert.ok(!LINK_CODE.test("has space in it"));
});

test("a signature over the link message checks out for that wallet and no other text", async () => {
  // A fresh random key made for this run only; nothing is stored.
  const acct = privateKeyToAccount(generatePrivateKey());
  const msg = discordLinkMessage("214921134477541377", "aB3dE6gH9k");
  const signature = await acct.signMessage({ message: msg });
  assert.equal(await verifyMessage({ address: acct.address, message: msg, signature }), true);
  const other = discordLinkMessage("214921134477541378", "aB3dE6gH9k");
  assert.equal(await verifyMessage({ address: acct.address, message: other, signature }), false);
  const [addr, sig] = linkReply(acct.address, signature).split(".");
  assert.equal(addr, acct.address.toLowerCase());
  assert.equal(sig, signature);
});
