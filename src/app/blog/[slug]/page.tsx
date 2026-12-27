import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getArticle, listArticles } from "@/lib/articles";
import { canonicalOrigin } from "@/lib/origin";
import "../../pages.css";

export const dynamic = "force-static";
// Only the slugs built by generateStaticParams; any other path is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return listArticles().map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const a = getArticle(slug);
  if (!a) return { title: "Article" };
  const image = `${canonicalOrigin()}/api/og?title=${encodeURIComponent(a.title)}&subtitle=${encodeURIComponent(a.subtitle)}`;
  return {
    title: a.title,
    description: a.subtitle,
    openGraph: {
      title: a.title,
      description: a.subtitle,
      type: "article",
      images: [{ url: image, width: 1200, height: 800 }],
    },
    twitter: { card: "summary_large_image", title: a.title, description: a.subtitle, images: [image] },
  };
}

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const a = getArticle(slug);
  if (!a) notFound();

  return (
    <main className="pg pg-top">
      <Link href="/blog" className="pg-link inline-flex min-h-11 items-center">
        Back to the blog
      </Link>
      <header className="mt-4 mb-10">
        <h1>
          {a.title}
        </h1>
        {a.subtitle && <p className="pg-lead">{a.subtitle}</p>}
        <p className="pg-small">
          {a.author}, <time dateTime={a.date}>{a.date}</time>
        </p>
      </header>

      <article className="article" dangerouslySetInnerHTML={{ __html: a.html }} />

      <footer className="mt-14">
        <Link href="/blog" className="btn-spark">
          More articles
        </Link>
      </footer>
    </main>
  );
}
