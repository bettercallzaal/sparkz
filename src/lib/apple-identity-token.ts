import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

const APPLE_ISSUER = "https://appleid.apple.com";
const APPLE_KEYS = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
const IOS_BUNDLE_ID = "com.trysparkz.app";

export type AppleIdentityVerifier = (token: string, nonce: string, jwks?: JWTVerifyGetKey) => Promise<string | null>;

const verifyWithApple: AppleIdentityVerifier = async (token, nonce, jwks = APPLE_KEYS) => {
  const clientId = process.env.SPARKZ_APPLE_CLIENT_ID?.trim();
  if (!clientId) return null;
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: APPLE_ISSUER,
      audience: [clientId, IOS_BUNDLE_ID],
      algorithms: ["RS256"],
    });
    return payload.nonce === nonce && typeof payload.sub === "string" && payload.sub.length > 0 && payload.sub.length <= 255
      ? payload.sub
      : null;
  } catch {
    return null;
  }
};

let verifier: AppleIdentityVerifier = verifyWithApple;

export function verifyAppleIdentityToken(token: string, nonce: string, jwks?: JWTVerifyGetKey): Promise<string | null> {
  return verifier(token, nonce, jwks);
}

export function setAppleIdentityVerifierForTests(fn: AppleIdentityVerifier | null): void {
  verifier = fn ?? verifyWithApple;
}
