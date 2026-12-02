import { test } from "node:test";
import assert from "node:assert/strict";
import { HEARTH_HAT_CLAIM_URLS, hearthHatClaimUrl } from "./hearth-hat-claim";
import { GET, HEAD } from "@/app/c/[slug]/hat/route";

// ORD-1254: /c/sparkz/hat answers a 307 to exactly the Sparkz Alpha hat claim link, even
// when the request carries extra query parameters; Hearths without a link answer 404.
const EXPECTED =
  "https://zao-hats.vercel.app/?claim=0x000000e200010001001000010001000000000000000000000000000000000000&hatter=0xF1Ad833601Fc47dF4A741ca0CE0E0F98582629Ff";

const ctx = (slug: string) => ({ params: Promise.resolve({ slug }) });

test("sparkz claim link is the exact URL with only claim and hatter", () => {
  assert.equal(HEARTH_HAT_CLAIM_URLS.sparkz, EXPECTED);
  assert.equal(hearthHatClaimUrl("sparkz"), EXPECTED);
  assert.deepEqual([...new URL(EXPECTED).searchParams.keys()], ["claim", "hatter"]);
});

test("/c/sparkz/hat forwards with a 307 and ignores the incoming query", async () => {
  const req = new Request("https://trysparkz.com/c/sparkz/hat?x=1&claim=evil");
  for (const handler of [GET, HEAD]) {
    const res = await handler(req, ctx("sparkz"));
    assert.equal(res.status, 307);
    assert.equal(res.headers.get("location"), EXPECTED);
  }
});

test("Hearths without a configured claim link answer 404", async () => {
  for (const slug of ["zoostr", "Sparkz", "toString", "__proto__", ""]) {
    assert.equal(hearthHatClaimUrl(slug), null);
    const res = await GET(new Request(`https://trysparkz.com/c/${slug}/hat`), ctx(slug));
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("location"), null);
  }
});
