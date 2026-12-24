import { test } from "node:test";
import assert from "node:assert/strict";
import { getArticle, listArticles } from "@/lib/articles";

test("articles about token issuance stay out of public blog routes", () => {
  const publicSlugs = listArticles().map((article) => article.slug);
  assert.equal(publicSlugs.includes("clanker-graduation-rail"), false);
  assert.equal(publicSlugs.includes("start-with-a-spark"), false);
  assert.equal(getArticle("clanker-graduation-rail"), null);
  assert.equal(getArticle("start-with-a-spark"), null);
});

test("an article slug outside lowercase words and hyphens never reaches the file read", () => {
  for (const slug of ["../README", "..%2fREADME", "README", "a/b", "a.b", ""]) {
    assert.equal(getArticle(slug), null, slug);
  }
});
