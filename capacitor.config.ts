import type { CapacitorConfig } from "@capacitor/cli";

// Sparkz iPhone shell for TestFlight.
//
// Sparkz is a server-rendered Next.js app (API routes, middleware, a Postgres database), so it
// cannot be exported to static files and bundled into the app. The native shell is a
// thin WebView that loads the live site. Every deploy to Vercel updates the app with
// no new TestFlight build. `cap-www/` holds only the loading screen shown for the
// first second while the live site loads.
//
// To build: see docs/TESTFLIGHT.md (needs a Mac with Xcode).
const config: CapacitorConfig = {
  appId: "com.trysparkz.app",
  appName: "Sparkz",
  webDir: "cap-www",
  server: {
    url: "https://trysparkz.com",
    // Hosts the WebView may navigate to in-app. Anything else opens in Safari.
    allowNavigation: [
      "trysparkz.com",
      "*.trysparkz.com",
      // Keep Android OAuth provider redirects in the app WebView so the callback sets
      // the session cookie in the same WebView. Apple/GitHub buttons remain hidden on iOS.
      "appleid.apple.com",
      "github.com",
      "sparkz.lol",
      "*.vercel.app",
      "*.supabase.co",
      // Sign in with Farcaster relay + Warpcast web fallback
      "relay.farcaster.xyz",
      "*.farcaster.xyz",
      "warpcast.com",
      "*.warpcast.com",
      // Reown AppKit / WalletConnect
      "*.walletconnect.com",
      "*.walletconnect.org",
      "*.reown.com",
    ],
  },
  ios: {
    // Lets the site recognise the app (NativeShell.tsx) even if the native bridge
    // is not injected into the remote page.
    appendUserAgent: "SparkzApp",
    // "never": the native tab bar plugin reports its own insets as CSS variables
    // (NativeChrome.tsx, shell.css); "always" would add the system inset on top.
    contentInset: "never",
    backgroundColor: "#0a0908",
    preferredContentMode: "mobile",
    limitsNavigationsToAppBoundDomains: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 800,
      launchAutoHide: true,
      backgroundColor: "#0a0908",
      showSpinner: false,
    },
  },
};

export default config;
