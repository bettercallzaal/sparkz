import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { verifyAppleIdentityToken } from "./apple-identity-token";

const CLIENT_ID = "com.trysparkz.signin";
const ISSUER = "https://appleid.apple.com";
const NONCE = "server-issued-nonce";
const KEY_ID = "local-test-key";
const previousClientId = process.env.SPARKZ_APPLE_CLIENT_ID;

before(() => {
  process.env.SPARKZ_APPLE_CLIENT_ID = CLIENT_ID;
});

after(() => {
  if (previousClientId === undefined) delete process.env.SPARKZ_APPLE_CLIENT_ID;
  else process.env.SPARKZ_APPLE_CLIENT_ID = previousClientId;
});

async function createKeys() {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  jwk.kid = KEY_ID;
  jwk.alg = "RS256";
  jwk.use = "sig";
  return { privateKey, jwks: createLocalJWKSet({ keys: [jwk] }) };
}

async function sign(
  privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"],
  claims: { issuer?: string; audience?: string; nonce?: string; expiration?: number } = {},
) {
  const builder = new SignJWT({ nonce: claims.nonce ?? NONCE })
    .setProtectedHeader({ alg: "RS256", kid: KEY_ID })
    .setIssuer(claims.issuer ?? ISSUER)
    .setAudience(claims.audience ?? CLIENT_ID)
    .setSubject("apple-user-1")
    .setIssuedAt();
  if (claims.expiration !== undefined) builder.setExpirationTime(claims.expiration);
  else builder.setExpirationTime("5m");
  return builder.sign(privateKey);
}

test("Apple identity verifier rejects a token signed by a different key", async () => {
  const trusted = await createKeys();
  const attacker = await createKeys();
  const forged = await sign(attacker.privateKey);
  assert.equal(await verifyAppleIdentityToken(forged, NONCE, trusted.jwks), null);
});

test("Apple identity verifier rejects a token with the wrong audience", async () => {
  const keys = await createKeys();
  const wrongAudience = await sign(keys.privateKey, { audience: "com.example.other" });
  assert.equal(await verifyAppleIdentityToken(wrongAudience, NONCE, keys.jwks), null);
});

test("Apple identity verifier rejects a token with the wrong issuer", async () => {
  const keys = await createKeys();
  const wrongIssuer = await sign(keys.privateKey, { issuer: "https://example.com" });
  assert.equal(await verifyAppleIdentityToken(wrongIssuer, NONCE, keys.jwks), null);
});

test("Apple identity verifier rejects an expired token", async () => {
  const keys = await createKeys();
  const expired = await sign(keys.privateKey, { expiration: Math.floor(Date.now() / 1000) - 1 });
  assert.equal(await verifyAppleIdentityToken(expired, NONCE, keys.jwks), null);
});

test("Apple identity verifier rejects a token with the wrong nonce", async () => {
  const keys = await createKeys();
  const wrongNonce = await sign(keys.privateKey, { nonce: "different-nonce" });
  assert.equal(await verifyAppleIdentityToken(wrongNonce, NONCE, keys.jwks), null);
});

test("Apple identity verifier accepts a correctly signed token with expected claims", async () => {
  const keys = await createKeys();
  const valid = await sign(keys.privateKey);
  assert.equal(await verifyAppleIdentityToken(valid, NONCE, keys.jwks), "apple-user-1");
});
