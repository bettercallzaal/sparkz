"use client";

import { useEffect } from "react";
import { trackEvent } from "@/lib/analytics-client";

// One hearth_view per Hearth page load (lib/analytics.ts). The slug is the public URL
// part, never who is looking. Does nothing while analytics is off.
export default function HearthViewEvent({ slug }: { slug: string }) {
  useEffect(() => {
    trackEvent("hearth_view", { hearth: slug });
  }, [slug]);
  return null;
}
