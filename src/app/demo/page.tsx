import Link from "next/link";
import "../pages.css";
import "../words.css";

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
    <div className="step">
      <span className="spark-text" aria-hidden>
        {n}
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

export default function DemoPage() {
  return (
    <main className="pg pg-top show">
      <section className="show-top">
        <div>
          <h1>Start with a spark.</h1>
          <p className="pg-lead">
            Sparkz starts with a <span className="spark-text font-semibold">spark</span>:
            a real project, its people, and the support and momentum they build together.
          </p>
          <p className="pg-go">
            <Link href="/explore" className="btn-spark">
              See the Hearths
            </Link>
            <Link href="/profile">Sign in</Link>
          </p>
        </div>
        <Link href="/c/coc-concertz" className="show-pic" aria-label="COC Concertz, a live Hearth">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/hearths/small/coc-concertz.webp" alt="" />
        </Link>
      </section>

      <section>
        <h2 className="big">The idea, through one example</h2>
        <p>
          <b>COC Concertz</b> throws live concerts in the metaverse. On Sparkz it&apos;s
          a <span className="spark-text font-semibold">Hearth</span>, instead of a speculative product. It has an
          identity, a Farcaster home (<span className="font-mono text-accent">/zao</span>), supporters who back
          the work, and free boosts from the community. Every show is a Spark that grows it.
        </p>
        <p className="pg-go">
          <Link href="/c/coc-concertz">See the live Hearth</Link>
        </p>
      </section>

      <section>
        <h2 className="big">The loop</h2>
        <div className="steps">
          <Step n="1" title="Open a Hearth">
            Identity, backers, boosts, and project activity. No crypto wallet
            needed to start.
          </Step>
          <Step n="2" title="People back it">
            Supporters boost and collect. The boost engine amplifies the creator and
            the community that shows up.
          </Step>
          <Step n="3" title="Share it on Farcaster">
            Share a Hearth on Farcaster with its Share button. You send the post
            yourself. The game is internet traffic; Farcaster eats first.
          </Step>
          <div className="web-only">
            <Step n="4" title="Grow together">
              The people around a Hearth help it reach more supporters and build a lasting record.
            </Step>
          </div>
        </div>
      </section>

      {/* The classes here are plain; words.css (.show section) gives the section its look. */}
      <section className="web-only border-t border-border py-8">
        <h2 className="big">Why it&apos;s different</h2>
        <p>
          The value is the accumulating Hearth: identity, backers, boosts and the Sparks that grew them. A quiet
          community isn&apos;t healthy. A small project with growing contributors and repeat backers is, at any stage.
        </p>
        <p className="pg-go">
          <Link href="/explore" className="btn-spark">
            Explore every ZAO Hearth
          </Link>
        </p>
      </section>
    </main>
  );
}
