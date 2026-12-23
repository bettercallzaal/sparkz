"use client";

import { useState } from "react";
import Link from "next/link";
import { useViewer, useViewerProfile } from "@/lib/view-as";
import { FEEDBACK_URL } from "./feedback-url";

const LINKS = [
  { href: "/explore", label: "Explore" },
  { href: "/explore?music=1", label: "Listen" },
  { href: "/demo", label: "How it works" },
];

const LINK_CLASS =
  "block min-h-11 border-b border-border/60 py-3 text-sm text-muted hover:text-foreground active:text-foreground";

// Mobile nav disclosure (shown < sm; the full nav shows inline on larger screens).
export default function MobileNav() {
  const [open, setOpen] = useState(false);
  // Any verified session (Farcaster, a wallet, Apple, GitHub, Google or email), same
  // read as Boost, or a Farcaster sign-in the server read has not caught up with.
  const { isAuthenticated } = useViewerProfile();
  const { hasSession } = useViewer();
  const links = [...LINKS, { href: "/profile", label: isAuthenticated || hasSession ? "Account" : "Sign in" }];

  return (
    <div className="sm:hidden web-only">
      <button
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 w-11 items-center justify-center rounded-lg border border-border text-muted active:bg-white/10"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          {open ? (
            <>
              <path d="M6 6l12 12" />
              <path d="M18 6l-12 12" />
            </>
          ) : (
            <>
              <path d="M3 6h18" />
              <path d="M3 12h18" />
              <path d="M3 18h18" />
            </>
          )}
        </svg>
      </button>

      {open && (
        <>
          <button
            aria-hidden
            tabIndex={-1}
            onClick={() => setOpen(false)}
            className="fixed inset-0 top-14 z-40 bg-black/40"
          />
          <nav className="absolute inset-x-0 top-14 z-50 border-b border-border bg-background/95 backdrop-blur-md">
            <ul className="mx-auto flex max-w-5xl flex-col px-4 py-2">
              {links.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    onClick={() => setOpen(false)}
                    className={LINK_CLASS}
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
              <li>
                <a
                  href={FEEDBACK_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  className={LINK_CLASS}
                >
                  Feedback
                </a>
              </li>
            </ul>
          </nav>
        </>
      )}
    </div>
  );
}
