import test from "node:test";
import assert from "node:assert/strict";
import { createQueryClient } from "@/lib/db/query";
import { cachedPublicRead, changesPublicLists } from "@/lib/public-cache";

// The statements the real query builder writes, so a change to its SQL shape fails here
// instead of leaving a hidden Hearth in the saved lists.
const seen: string[] = [];
const db = createQueryClient(async (text) => {
  seen.push(text);
  return { rows: [], rowCount: 0 };
});
const last = async (run: PromiseLike<unknown>) => {
  await run;
  return seen[seen.length - 1];
};

test("every write to a public table clears the saved lists", async () => {
  for (const table of ["hearths", "hearth_backers", "meme_receipts", "admin_settings"]) {
    assert.ok(changesPublicLists(await last(db.from(table).insert({ name: "a" }))), `${table} insert`);
    assert.ok(changesPublicLists(await last(db.from(table).update({ name: "a" }).eq("id", "1"))), `${table} update`);
    assert.ok(changesPublicLists(await last(db.from(table).delete().eq("id", "1"))), `${table} delete`);
  }
});

test("reads and writes to other tables leave the saved lists alone", async () => {
  assert.equal(changesPublicLists(await last(db.from("hearths").select("*"))), false);
  assert.equal(changesPublicLists(await last(db.from("user_blocks").insert({ blocker_id: "a" }))), false);
});

test("a failed read throws, so it is never saved as an empty list", async () => {
  await assert.rejects(cachedPublicRead("t", async () => { throw new Error("down"); }), /down/);
});
