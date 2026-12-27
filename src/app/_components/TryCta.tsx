"use client";

import Link from "next/link";
import { useViewer, useViewerProfile } from "@/lib/view-as";

// The header's "Try Sparkz" call to action, for signed-out visitors only. Zaal, 16 Nov
// 2026 ("too many buttons"): signed in, the header showed his avatar, Try Sparkz and
// the menu. A signed-in person has already tried it.
export default function TryCta() {
  const { isAuthenticated } = useViewerProfile();
  const { hasSession } = useViewer();
  if (isAuthenticated || hasSession) return null;
  return (
    <Link href="/explore" className="web-only btn-spark inline-flex min-h-11 items-center rounded-lg px-4 text-sm">
      Try Sparkz
    </Link>
  );
}
