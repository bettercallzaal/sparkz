import { test } from "node:test";
import assert from "node:assert/strict";
import { HAT_CLAIM_URL } from "./hat-claim";
import { GET as hatGet, HEAD as hatHead } from "../app/hat/route";
import { GET as alphaGet } from "../app/alpha-hat/route";
import { GET as hearthGet } from "../app/c/[slug]/hat/route";

// ORD-1226: /hat, /alpha-hat and /c/sparkz/hat answer a 307 to exactly the claim URL,
// even when the request carries extra query parameters.
const EXPECTED =
  "https://zao-hats.vercel.app/?claim=0x000000e200010001001000010001000000000000000000000000000000000000&hatter=0xF1Ad833601Fc47dF4A741ca0CE0E0F98582629Ff";

function assertExact(res: Response) {
  assert.equal(res.status, 307);
  assert.equal(res.headers.get("location"), EXPECTED);
}

test("claim URL is the exact link with only claim and hatter", () => {
  assert.equal(HAT_CLAIM_URL, EXPECTED);
  const u = new URL(HAT_CLAIM_URL);
  assert.deepEqual([...u.searchParams.keys()], ["claim", "hatter"]);
});

test("/hat and /alpha-hat ignore extra query parameters", () => {
  assertExact(hatGet());
  assertExact(hatHead());
  assertExact(alphaGet());
});

test("/c/sparkz/hat forwards; other Hearths 404", async () => {
  const req = new Request("https://trysparkz.com/c/sparkz/hat?x=1&claim=evil");
  assertExact(await hearthGet(req, { params: Promise.resolve({ slug: "sparkz" }) }));
  const other = await hearthGet(req, { params: Promise.resolve({ slug: "zoostr" }) });
  assert.equal(other.status, 404);
  assert.equal(other.headers.get("location"), null);
});
