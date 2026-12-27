import { Fragment } from "react";
import Link from "next/link";
import Avatar from "./Avatar";
import ProjectsView from "./ProjectsView";
import { hearthLogo } from "@/lib/hearth-logo";
import { emptyProjectsLine, pickTopFive } from "@/lib/showcase";
import type { PublicHearth } from "@/lib/sanitize";

// The Home page's projects, two ways: a list (picture, name, one line, the whole row opens
// the Hearth) and large picture cards. Both are in the page and ProjectsView's data-view
// shows one, so a visitor's remembered choice needs no second load and nothing jumps. The
// hidden one is display:none, so a screen reader and the Tab key meet each project once.
// What gets a row or a card is decided in lib/showcase.ts. The {" "} between neighbours keeps
// their words apart for a search engine; the layout does not draw it.
export default function Showcase({ hearths, unavailable = false }: { hearths: PublicHearth[]; unavailable?: boolean }) {
  const { projects, plain, cards } = pickTopFive(hearths, hearthLogo);

  if (cards.length === 0) {
    return <p className="text-sm text-muted">{emptyProjectsLine(unavailable)}</p>;
  }
  return (
    <ProjectsView>
      <div className="group-data-[view=cards]/pv:hidden">
        <ul className="space-y-3">
          {projects.map(({ hearth, companion, picture, story }) => (
            <li key={hearth.slug} className="rounded-xl border border-border bg-card">
              <Link href={`/c/${hearth.slug}`} className="flex items-center gap-4 rounded-xl p-3 hover:bg-accent/5">
                <span aria-hidden>
                  <Avatar name={hearth.name} image={picture} className="h-20 w-20 text-3xl" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold leading-tight">{hearth.name}</span>{" "}
                  <span className="mt-1 line-clamp-2 text-sm text-muted">{story}</span>
                </span>{" "}
                <span aria-hidden className="text-xl text-accent">&rsaquo;</span>
              </Link>{" "}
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
        {plain.length > 0 && (
          <p className="mt-4 flex flex-wrap items-center gap-x-4 text-sm text-muted">
            Also in The ZAO:{" "}
            {plain.map((h) => (
              <Fragment key={h.slug}>
                <Link href={`/c/${h.slug}`} className="inline-flex min-h-11 items-center text-accent hover:underline">
                  {h.name}
                </Link>{" "}
              </Fragment>
            ))}
          </p>
        )}
      </div>

      {/* Cards: a Hearth with no picture shows its name on a plain background instead. */}
      <ul className="hidden gap-5 group-data-[view=cards]/pv:grid sm:grid-cols-2">
        {cards.map(({ hearth, companion, picture, story }) => (
          <li key={hearth.slug} className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card">
            <Link href={`/c/${hearth.slug}`} className="block flex-1 hover:bg-accent/5">
              {picture ? (
                <span aria-hidden className="block aspect-[4/3] w-full overflow-hidden">
                  <Avatar name={hearth.name} image={picture} className="h-full w-full !rounded-none text-6xl" />
                </span>
              ) : (
                <span
                  aria-hidden
                  className="grid aspect-[4/3] w-full place-items-center border-b border-border bg-background px-4 text-center text-2xl font-semibold leading-tight text-accent"
                >
                  {hearth.name}
                </span>
              )}{" "}
              <span className="block p-4">
                <span className="block text-xl font-semibold leading-tight">{hearth.name}</span>{" "}
                <span className="mt-1 line-clamp-2 text-sm text-muted">{story}</span>
              </span>
            </Link>{" "}
            {companion && (
              <Link
                href={`/c/${companion.slug}`}
                className="flex min-h-11 items-center border-t border-border px-4 text-sm text-accent hover:underline"
              >
                Also: {companion.name}
              </Link>
            )}
          </li>
        ))}
      </ul>

      <p className="mt-2 text-sm">
        <Link href="/explore" className="inline-flex min-h-11 items-center text-accent hover:underline">
          See all {hearths.length} Hearths
        </Link>
      </p>
    </ProjectsView>
  );
}
