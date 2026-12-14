import { clientDsn, crashEnabled } from "@/lib/crash";

// Browser crash tracking (ORD-1045 item 4). No NEXT_PUBLIC_SPARKZ_SENTRY_DSN means the SDK
// is never fetched and nothing touches the network.
if (crashEnabled(clientDsn())) {
  void import("@/lib/crash-client").then((m) => m.initClientCrashReporting());
}
