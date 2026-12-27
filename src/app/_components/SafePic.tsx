"use client";

import { useState, type ReactNode } from "react";

// A Hearth or profile picture that falls back when its host is down, instead of the
// browser's broken-image mark. Many of these pictures live on other people's servers.
export default function SafePic({
  src,
  className,
  lazy = false,
  children,
}: {
  src: string;
  className?: string;
  lazy?: boolean;
  /** Shown when the picture will not load. */
  children: ReactNode;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (broken === src) return children;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      // It can fail before React is listening, so look once when it is attached too.
      ref={(el) => { if (el?.complete && el.naturalWidth === 0) setBroken(src); }}
      src={src}
      alt=""
      loading={lazy ? "lazy" : undefined}
      draggable={false}
      onError={() => setBroken(src)}
      className={className}
    />
  );
}
