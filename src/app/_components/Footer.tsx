import Link from "next/link";
import Flame from "./Flame";

// Global footer - on every page via the root layout, so no page is a dead end. Kept to one
// row (design pass, Zaal 14 Nov 2026).
export default function Footer() {
  return (
    <footer className="web-only mt-auto border-t border-border">
      <div className="mx-auto max-w-5xl px-4 py-8 text-sm text-muted">
        <div className="flex flex-wrap items-center gap-x-5">
          <Link href="/" className="flex min-h-11 items-center gap-2 font-semibold text-foreground">
            <Flame className="h-5 w-5" />
            Sparkz
          </Link>
          <Link href="/explore" className="inline-flex min-h-11 items-center hover:text-foreground">
            Explore
          </Link>
          <Link href="/manifesto" className="inline-flex min-h-11 items-center hover:text-foreground">
            Manifesto
          </Link>
          <Link href="/blog" className="inline-flex min-h-11 items-center hover:text-foreground">
            Blog
          </Link>
          <Link href="/features" className="inline-flex min-h-11 items-center hover:text-foreground">
            Features
          </Link>
          <a href="/llms.txt" className="inline-flex min-h-11 items-center hover:text-foreground">
            llms.txt
          </a>
          <Link href="/access" className="inline-flex min-h-11 items-center hover:text-foreground">
            What you can do
          </Link>
          <Link href="/help" className="inline-flex min-h-11 items-center hover:text-foreground">
            Help
          </Link>
          <a
            href="https://github.com/bettercallzaal/sparkz"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center hover:text-foreground"
          >
            GitHub
          </a>
          <Link href="/profile" className="inline-flex min-h-11 items-center hover:text-foreground">
            Account
          </Link>
          <Link href="/terms" className="inline-flex min-h-11 items-center hover:text-foreground">
            Terms
          </Link>
          <Link href="/privacy" className="inline-flex min-h-11 items-center hover:text-foreground">
            Privacy
          </Link>
        </div>
        <p className="mt-6 text-xs">Back the album.</p>
        <p className="mt-2 text-xs">
          Wallet connection: Portions © 2025 Reown, Inc. All Rights Reserved.{" "}
          <a
            href="https://github.com/bettercallzaal/sparkz/blob/main/NOTICE"
            target="_blank"
            rel="noreferrer"
            className="hover:underline"
          >
            Notices
          </a>
        </p>
      </div>
    </footer>
  );
}
