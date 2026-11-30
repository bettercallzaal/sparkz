import Link from "next/link";
import Flame from "@/app/_components/Flame";

export const dynamic = "force-static";

export const metadata = {
  title: "How Sparkz works",
  description: "How Sparkz keeps each project's work and contributors together.",
};

function Step({
  n,
  title,
  children,
}: {
  n: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="glass p-4">
      <div className="mb-1 flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full spark-gradient text-xs font-bold text-black">
          {n}
        </span>
        <h3 className="text-base font-semibold">{title}</h3>
      </div>
      <p className="text-sm leading-relaxed text-muted">{children}</p>
    </div>
  );
}

export default function DemoPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4">
      {/* Hero */}
      <section className="pt-14 pb-8">
        <div className="mb-3 flex items-center gap-2">
          <Flame className="h-7 w-7 flame-live" />
          <span className="text-xs font-medium uppercase tracking-widest text-accent">
            How Sparkz works
          </span>
        </div>
        <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Start with the work.
        </h1>
        <p className="mt-4 text-lg text-muted">
          Sparkz gives each project a <span className="spark-text font-semibold">Hearth</span>:
          a home for its identity, supporters, activity and contributors. People can
          take part without speculation or a wallet. Back the album and credit the people.
        </p>
      </section>

      {/* The example */}
      <section className="border-t border-border py-8">
        <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-muted">
          The idea, through one example
        </h2>
        <div className="card-solid p-5">
          <p className="text-sm leading-relaxed">
            <span className="font-semibold">COC Concertz</span> throws live concerts in
            the metaverse. On Sparkz it&apos;s a <span className="spark-text font-semibold">Hearth</span> -
            with an identity, a Farcaster home (
            <span className="font-mono text-accent">/zao</span>), supporters who back
            the work, and free boosts from the community. Every show is a Spark that
            grows it. Supporters and contributors become part of its public record.
          </p>
          <Link
            href="/c/coc-concertz"
            className="mt-4 inline-block btn-spark rounded-md px-4 py-2 text-sm"
          >
            See the live Hearth
          </Link>
        </div>
      </section>

      {/* The loop */}
      <section className="border-t border-border py-8">
        <h2 className="mb-4 text-sm font-medium uppercase tracking-wide text-muted">
          The loop
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Step n="1" title="An administrator opens a Hearth">
            Identity, supporters, boosts and project context in one place.
          </Step>
          <Step n="2" title="People back it">
            Supporters boost and collect. The boost engine amplifies the creator and
            the community that shows up.
          </Step>
          <Step n="3" title="Distributed on Farcaster">
            Sparks and updates cast to the Hearth&apos;s Farcaster channel. The
            game is internet traffic; Farcaster eats first.
          </Step>
          <div className="web-only">
            <Step n="4" title="Keep building">
              Every show, update and contribution adds to the Hearth&apos;s history.
            </Step>
          </div>
        </div>
      </section>

      {/* The moat */}
      <section className="web-only border-t border-border py-8">
        <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-muted">
          Why it&apos;s different
        </h2>
        <p className="text-sm leading-relaxed text-muted">
          The value is the accumulating Hearth: identity, supporters, boosts and
          the contributions that grew them. The record helps a project recognize
          the people who keep showing up.
        </p>
      </section>

      {/* See it live */}
      <section className="border-t border-border py-8">
        <h2 className="mb-4 text-sm font-medium uppercase tracking-wide text-muted">
          See it live
        </h2>
        <Link
          href="/explore"
          className="mb-2 flex items-center justify-between spark-gradient rounded-lg p-4 text-black"
        >
          <div>
            <div className="font-semibold">Explore every ZAO Spark</div>
            <div className="text-xs opacity-80">
              Filter the whole ecosystem by type, status, backing, integrations
            </div>
          </div>
          <span className="text-lg">-&gt;</span>
        </Link>
        <div className="grid gap-2 sm:grid-cols-2">
          <Link href="/explore" className="glass glass-hover p-3">
            <div className="font-medium">The directory</div>
            <div className="text-xs text-muted">every Spark + its parameters, filterable</div>
          </Link>
          <Link href="/profile" className="glass glass-hover p-3">
            <div className="font-medium">Sign in with Farcaster</div>
            <div className="text-xs text-muted">your identity across Sparkz</div>
          </Link>
        </div>
      </section>

      <footer className="border-t border-border py-8 text-xs text-muted">
        Sparkz - back the work, build the collective, earn transparently. Part of the
        ZAO ecosystem.
      </footer>
    </main>
  );
}
