import { test } from "node:test";
import assert from "node:assert/strict";
import { hatClaimUrl } from "./hat-claim";
import { GET as hearthGet, HEAD as hearthHead } from "../app/c/[slug]/hat/route";

// ORD-1226: /c/sparkz/hat answers a 307 to exactly the claim URL, even when the request
// carries extra query parameters. A Hearth with no hat link answers a 404.
const EXPECTED =
  "https://zao-hats.vercel.app/?claim=0x000000e200010001001000010001000000000000000000000000000000000000&hatter=0xF1Ad833601Fc47dF4A741ca0CE0E0F98582629Ff";

const ctx = (slug: string) => ({ params: Promise.resolve({ slug }) });

test("the sparkz claim URL is the exact link with only claim and hatter", () => {
  assert.equal(hatClaimUrl("sparkz"), EXPECTED);
  const u = new URL(EXPECTED);
  assert.deepEqual([...u.searchParams.keys()], ["claim", "hatter"]);
});

test("/c/sparkz/hat forwards and ignores extra query parameters", async () => {
  const req = new Request("https://trysparkz.com/c/sparkz/hat?x=1&claim=evil");
  for (const handler of [hearthGet, hearthHead]) {
    const res = await handler(req, ctx("sparkz"));
    assert.equal(res.status, 307);
    assert.equal(res.headers.get("location"), EXPECTED);
  }
});

test("a Hearth with no hat link is a 404, not a redirect", async () => {
  const req = new Request("https://trysparkz.com/c/zoostr/hat");
  for (const slug of ["zoostr", "SPARKZ", "", "constructor", "__proto__", "toString"]) {
    const res = await hearthGet(req, ctx(slug));
    assert.equal(res.status, 404, slug);
    assert.equal(res.headers.get("location"), null, slug);
  }
});
