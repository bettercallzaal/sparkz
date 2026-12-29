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
    <Link href="/explore" className="web-only btn-spark rounded-lg px-4 py-1.5 text-sm max-sm:flex max-sm:h-9 max-sm:items-center max-sm:px-3.5 max-sm:py-0 max-sm:shadow-none!">
      Try Sparkz
    </Link>
  );
}
