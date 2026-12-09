import type { NextConfig } from "next";

// Stub the optional @x402/* payment modules that @coinbase/cdp-sdk lazy-imports
// (reached transitively via Reown's wagmi adapter -> @wagmi/connectors baseAccount
// -> @base-org/account -> @coinbase/cdp-sdk). They are optional and never used by
// Sparkz; aliasing them to an empty module stops Turbopack failing on the
// unresolved specifiers during the Vercel build. Alias value is relative to the
// project root (Turbopack resolves it there).
const x402Stub = "./src/lib/x402-stub.ts";

const nextConfig: NextConfig = {
  turbopack: {
    resolveAlias: {
      "@x402/core/client": x402Stub,
      "@x402/evm": x402Stub,
      "@x402/evm/exact/client": x402Stub,
      "@x402/evm/upto/client": x402Stub,
      "@x402/svm/exact/client": x402Stub,
    },
  },
  // Admin pages, their sign-in screen and the Hearth owner settings pages cannot be framed. The public app, including
  // profile and mini-app routes, stays frameable while Farcaster client origins remain undecided.
  async headers() {
    return [
      {
        source: "/admin",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        source: "/admin/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        source: "/admin-sign-in",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        source: "/c/:slug/settings",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        source: "/c/:slug/settings/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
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
  // ORD-1268: /collabs (double l) is a common misspelling of the /colabs page.
  async redirects() {
    return [{ source: "/collabs", destination: "/colabs", permanent: true }];
  },
};

export default nextConfig;
