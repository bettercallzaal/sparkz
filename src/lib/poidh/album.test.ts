import { test } from "node:test";
import assert from "node:assert/strict";
import { albumSlug, fileInAlbum } from "./album";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test("album names follow poidh's rule and are lowercased", () => {
  assert.equal(albumSlug.parse(" WeThemMedia "), "wethemmedia");
  assert.equal(albumSlug.parse("public-goods"), "public-goods");
  for (const bad of ["", "we them media", "media2", "-media", "media-", "a--b", "a".repeat(31)]) {
    assert.equal(albumSlug.safeParse(bad).success, false, bad);
  }
});

test("an indexed bounty is filed under poidh's own id, not the on-chain id", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const result = await fileInAlbum("582", "wethemmedia", async (url, init) => {
    calls.push({ url, init });
    if (url.includes("bounties.isNewlyCreated")) return json({ result: { data: { json: { id: 1568, onChainId: 582, chainId: 8453 } } } });
    return json({ result: { data: { json: { bountyId: 1568, chainId: 8453, album: "wethemmedia" } } } });
  });
  assert.equal(result, "set");
  assert.equal(calls.length, 2);
  assert.deepEqual(JSON.parse(decodeURIComponent(calls[0].url.split("input=")[1])), { json: { id: 582, chainId: 8453 } });
  assert.equal(calls[1].init?.method, "POST");
  assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { json: { bountyId: 1568, chainId: 8453, album: "wethemmedia" } });
});

test("not indexed yet asks again and never calls the write", async () => {
  let writes = 0;
  const result = await fileInAlbum("582", "wethemmedia", async (url) => {
    if (url.includes("addToAlbum")) writes++;
    return json({ result: { data: { json: null } } });
  });
  assert.equal(result, "indexing");
  assert.equal(writes, 0);
});

test("poidh saying no (too late, or already in an album) is refused", async () => {
  const result = await fileInAlbum("582", "wethemmedia", async (url) =>
    url.includes("isNewlyCreated") ? json({ result: { data: { json: { id: 1568 } } } }) : json({ error: { json: { message: "The album can only be set when the bounty is created" } } }, 403),
  );
  assert.equal(result, "refused");
});

test("poidh down, or an answer in an unknown shape, is unavailable, never set", async () => {
  assert.equal(await fileInAlbum("582", "wethemmedia", async () => { throw new Error("down"); }), "unavailable");
  assert.equal(await fileInAlbum("582", "wethemmedia", async () => json({}, 500)), "unavailable");
  assert.equal(await fileInAlbum("582", "wethemmedia", async () => json({ result: { data: { json: { id: "1568" } } } })), "unavailable");
  const wrongAlbum = await fileInAlbum("582", "wethemmedia", async (url) =>
    url.includes("isNewlyCreated") ? json({ result: { data: { json: { id: 1568 } } } }) : json({ result: { data: { json: null } } }),
  );
  assert.equal(wrongAlbum, "unavailable");
});
