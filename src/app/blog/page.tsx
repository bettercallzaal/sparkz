import Link from "next/link";
import { listArticles } from "@/lib/articles";
import "../pages.css";

export const dynamic = "force-static";

export const metadata = {
  title: "Blog",
  description: "Short pieces on the thesis and the stack: the Hearth, Sparks and open social.",
  openGraph: {
    title: "Sparkz Blog",
    description: "The thesis and the stack.",
    images: [{ url: "/api/og?title=Blog&subtitle=The%20thesis%20and%20the%20stack.", width: 1200, height: 800 }],
  },
};

export default function BlogIndex() {
  const articles = listArticles();
  return (
    <main className="pg">
      <div className="blog-top">
        <div>
          <h1>Why we build it this way.</h1>
          <p className="pg-lead">The Sparkz blog: the thesis and the stack.</p>
        </div>
        <video autoPlay muted loop playsInline poster="/hearths/small/sparkz.webp" aria-hidden>
          <source src="/brand/sparkz-logo.webm" type="video/webm" />
          <source src="/brand/sparkz-logo.mp4" type="video/mp4" />
        </video>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="blog-still" src="/hearths/small/sparkz.webp" alt="" />
      </div>
      <ul className="blog-list">
        {articles.map((a) => (
          <li key={a.slug}>
            <Link href={`/blog/${a.slug}`}>
              <b>{a.title}</b>
              {a.subtitle && <p>{a.subtitle}</p>}
              <small>
                <time dateTime={a.date}>{a.date}</time>
              </small>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
