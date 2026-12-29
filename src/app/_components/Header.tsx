import Link from "next/link";
import Flame from "./Flame";
import HeaderAuth from "./HeaderAuth";
import MobileNav from "./MobileNav";
import { FEEDBACK_URL } from "./feedback-url";
import AddMiniApp from "./AddMiniApp";
import AppBack from "./AppBack";
import TryCta from "./TryCta";

// Global sticky header - every page gets it via the root layout. Flame home,
// a few key destinations, and a persistent "Try Sparkz" CTA so a first-time
// visitor always has a way forward.
// The {" "} between neighbouring links keeps their words apart for a search engine, which
// reads the text and not the layout. A flex row does not draw it, so nothing moves.
export default function Header() {
  return (
    <header className="sticky top-[env(safe-area-inset-top)] z-50 border-b border-border/80 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-4">
        <AppBack />
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <Flame className="h-6 w-6" />
          <span className="text-[17px] sm:text-[15px]">Sparkz</span>
        </Link>

        <nav className="ml-2 hidden items-center gap-5 text-sm text-muted sm:flex">
          <Link href="/explore" className="hover:text-foreground">
            Explore
          </Link>{" "}
          <Link href="/explore?music=1" className="hover:text-foreground">
            Listen
          </Link>{" "}
          <Link href="/demo" className="hover:text-foreground">
            How it works
          </Link>{" "}
          <a
            href={FEEDBACK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground"
          >
            Feedback
          </a>
        </nav>

        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <AddMiniApp />
          <HeaderAuth />{" "}
          <TryCta />
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
