import type { NextConfig } from "next";

// Stub the optional @x402/* payment modules that @coinbase/cdp-sdk lazy-imports
// (reached transitively via Reown's wagmi adapter -> @wagmi/connectors baseAccount
// -> @base-org/account -> @coinbase/cdp-sdk). They are optional and never used by
// Sparkz; aliasing them to an empty module stops Turbopack failing on the
// unresolved specifiers during the Vercel build. Alias value is relative to the
// project root (Turbopack resolves it there).
const x402Stub = "./src/lib/x402-stub.ts";

// ORD-1226: the hat claim link, hardcoded for now. Follow-up: read it from the admin
// settings panel once #493 merges. Temporary (307) so the target can change later
// without browsers caching the old one.
export const HAT_CLAIM_URL =
  "https://zao-hats.vercel.app/?claim=0x000000e200010001001000010001000000000000000000000000000000000000&hatter=0xF1Ad833601Fc47dF4A741ca0CE0E0F98582629Ff";
export const HAT_PATHS = ["/hat", "/alpha-hat", "/c/sparkz/hat"];

const nextConfig: NextConfig = {
  async redirects() {
    return HAT_PATHS.map((source) => ({ source, destination: HAT_CLAIM_URL, permanent: false }));
  },
  turbopack: {
    resolveAlias: {
      "@x402/core/client": x402Stub,
      "@x402/evm": x402Stub,
      "@x402/evm/exact/client": x402Stub,
      "@x402/evm/upto/client": x402Stub,
      "@x402/svm/exact/client": x402Stub,
    },
  },
  // Baseline security headers (backend review, 2026-11-19). frame-ancestors / X-Frame-Options
  // are left out on purpose: Farcaster clients embed Sparkz as a mini app in a frame, and
  // their exact origins have to be listed before framing can be restricted.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
