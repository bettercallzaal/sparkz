import Link from "next/link";
import Flame from "@/app/_components/Flame";

export const dynamic = "force-static";

export const metadata = {
  title: "How Sparkz works",
  description: "How Hearths, backing, and Sparks work together.",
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
          Start with a spark.
        </h1>
        <p className="mt-4 text-lg text-muted">
          Sparkz starts with a <span className="spark-text font-semibold">spark</span>:
          a real project, its people, and the support and momentum they build together.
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
            instead of a speculative product. It has an identity, a Farcaster home (
            <span className="font-mono text-accent">/zao</span>), supporters who back
            the work, and free boosts from the community. Every show is a Spark that
            grows it.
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
          <Step n="1" title="Open a Hearth">
            Identity, backers, boosts, and project activity. No crypto wallet
            needed to start.
          </Step>
          <Step n="2" title="People back it">
            Supporters boost and collect. The boost engine amplifies the creator and
            the community that shows up.
          </Step>
          <Step n="3" title="Share it on Farcaster">
            Share a Spark or update on Farcaster with the Share button. You send the
            post yourself. The game is internet traffic; Farcaster eats first.
          </Step>
          <div className="web-only">
            <Step n="4" title="Grow together">
              The people around a Hearth help it reach more supporters and build a lasting record.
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
          The value is the accumulating Hearth - identity, backers, boosts and the Sparks that grew them. A quiet community isn&apos;t healthy; a
          small project with growing contributors and repeat backers is - even
          at any stage.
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
            <div className="font-medium">Sign in</div>
            <div className="text-xs text-muted">your identity across Sparkz</div>
          </Link>
        </div>
      </section>

      <footer className="border-t border-border py-8 text-xs text-muted">
        Sparkz - back the work, build the collective, in the open. Part of the
        ZAO ecosystem.
      </footer>
    </main>
  );
}
