import Link from "next/link";
import Avatar from "./Avatar";
import { hearthLogo } from "@/lib/hearth-logo";
import { pickTopFive } from "@/lib/showcase";
import type { PublicHearth } from "@/lib/sanitize";

// The Home page's projects as one list: picture, name, one line, the whole row opens the
// Hearth. What gets a row is decided in lib/showcase.ts.
export default function Showcase({ hearths }: { hearths: PublicHearth[] }) {
  const { projects, plain } = pickTopFive(hearths, hearthLogo);

  if (projects.length === 0 && plain.length === 0) {
    return <p className="text-sm text-muted">Hearths are spinning up. Check back soon.</p>;
  }
  return (
    <>
      <ul className="space-y-3">
        {projects.map(({ hearth, companion, picture, story }) => (
          <li key={hearth.slug} className="rounded-xl border border-border bg-card">
            <Link href={`/c/${hearth.slug}`} className="flex items-center gap-4 rounded-xl p-3 hover:bg-accent/5">
              <span aria-hidden>
                <Avatar name={hearth.name} image={picture} className="h-20 w-20 text-3xl" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-semibold leading-tight">{hearth.name}</span>
                <span className="mt-1 line-clamp-2 text-sm text-muted">{story}</span>
              </span>
              <span aria-hidden className="text-xl text-accent">&rsaquo;</span>
            </Link>
            {companion && (
              <Link
                href={`/c/${companion.slug}`}
                className="flex min-h-11 items-center border-t border-border px-3 text-sm text-accent hover:underline"
              >
                Also: {companion.name}
              </Link>
            )}
          </li>
        ))}
      </ul>
      <PlainAndAll plain={plain} total={hearths.length} />
    </>
  );
}

function PlainAndAll({ plain, total }: { plain: PublicHearth[]; total: number }) {
  return (
    <>
      {plain.length > 0 && (
        <p className="mt-4 flex flex-wrap items-center gap-x-4 text-sm text-muted">
          Also in The ZAO:
          {plain.map((h) => (
            <Link key={h.slug} href={`/c/${h.slug}`} className="inline-flex min-h-11 items-center text-accent hover:underline">
              {h.name}
            </Link>
          ))}
        </p>
      )}
      <p className="mt-2 text-sm">
        <Link href="/explore" className="inline-flex min-h-11 items-center text-accent hover:underline">
          See all {total} Hearths
        </Link>
      </p>
    </>
  );
}
