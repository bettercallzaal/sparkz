import type { NextConfig } from "next";

// Stub the optional @x402/* payment modules that @coinbase/cdp-sdk lazy-imports
// (reached transitively via Reown's wagmi adapter -> @wagmi/connectors baseAccount
// -> @base-org/account -> @coinbase/cdp-sdk). They are optional and never used by
// Sparkz; aliasing them to an empty module stops Turbopack failing on the
// unresolved specifiers during the Vercel build. Alias value is relative to the
// project root (Turbopack resolves it there).
const x402Stub = "./src/lib/x402-stub.ts";

const PRIVATE_VIEWER_HEADERS = [
  { key: "Cache-Control", value: "private, no-store" },
  { key: "Vary", value: "Cookie" },
];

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
      // The Hearth page answers differently per viewer (an owner who blocked the viewer gets
      // notFound()), so no shared cache may hold it. Narrowest scope: only /c/:slug.
      {
        source: "/c/:slug",
        headers: PRIVATE_VIEWER_HEADERS,
      },
      // Home, Search and the Lore scenes render Hearth lists filtered by the viewer's blocks
      // (viewerOwnersWhoBlocked), so they get the same private headers. Exact sources only:
      // no static assets, no API routes (those set their own headers).
      { source: "/", headers: PRIVATE_VIEWER_HEADERS },
      { source: "/search", headers: PRIVATE_VIEWER_HEADERS },
      { source: "/lore", headers: PRIVATE_VIEWER_HEADERS },
      { source: "/lore/:path*", headers: PRIVATE_VIEWER_HEADERS },
    ];
  },
  // ORD-1268: /collabs (double l) is a common misspelling of the /colabs page.
  async redirects() {
    return [{ source: "/collabs", destination: "/colabs", permanent: true }];
  },
};

export default nextConfig;
