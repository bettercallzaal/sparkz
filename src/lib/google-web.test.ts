import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { googleAuthorizeUrl, googleWebClientId, readGoogleReturn } from "./google-web";

afterEach(() => {
  delete process.env.SPARKZ_GOOGLE_WEB_CLIENT_ID;
});

const saved = (o: object) => JSON.stringify({ state: "s1", link: false, next: null, ...o });

test("only a Google client id counts", () => {
  process.env.SPARKZ_GOOGLE_WEB_CLIENT_ID = "https://evil.example/";
  assert.equal(googleWebClientId(), null);
  process.env.SPARKZ_GOOGLE_WEB_CLIENT_ID = "off";
  assert.equal(googleWebClientId(), null);
  delete process.env.SPARKZ_GOOGLE_WEB_CLIENT_ID;
  assert.match(googleWebClientId() ?? "", /^541798318088-/, "the built-in id shared with SONGCHAINN");
  process.env.SPARKZ_GOOGLE_WEB_CLIENT_ID = " 123-web.apps.googleusercontent.com ";
  assert.equal(googleWebClientId(), "123-web.apps.googleusercontent.com");
});

test("the Google address asks for an ID token only and comes back to this site", () => {
  const u = new URL(googleAuthorizeUrl({ clientId: "c", origin: "https://trysparkz.com", nonce: "n", state: "s" }));
  assert.equal(u.origin + u.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(u.searchParams.get("redirect_uri"), "https://trysparkz.com/auth/google");
  assert.equal(u.searchParams.get("response_type"), "id_token");
  assert.equal(u.searchParams.get("scope"), "openid");
  assert.equal(u.searchParams.get("nonce"), "n");
});

test("a good return gives the token and where to go", () => {
  assert.deepEqual(readGoogleReturn("#state=s1&id_token=a.b.c", saved({ next: "/c/zabal#boost", link: true })), {
    ok: true, idToken: "a.b.c", link: true, next: "/c/zabal#boost",
  });
  assert.equal(readGoogleReturn("#state=s1&id_token=a.b.c", saved({})).next, "/profile");
});

test("a return this browser did not start is refused", () => {
  for (const s of [null, "not json", "null", saved({ state: "other" }), saved({ state: "" })]) {
    assert.equal(readGoogleReturn("#state=s1&id_token=a.b.c", s).ok, false);
  }
  assert.equal(readGoogleReturn("#id_token=a.b.c", saved({ state: undefined })).ok, false);
});

test("saying no at Google goes back quietly, and never to another site", () => {
  assert.deepEqual(readGoogleReturn("#state=s1&error=access_denied", saved({ next: "//evil.example" })), { ok: false, cancelled: true, next: "/profile" });
});
