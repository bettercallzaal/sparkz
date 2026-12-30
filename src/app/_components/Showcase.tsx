import { Fragment } from "react";
import Link from "next/link";
import Flame from "./Flame";
import SafePic from "./SafePic";
import ProjectsView from "./ProjectsView";
import { hearthLogo } from "@/lib/hearth-logo";
import { smallPicture } from "@/lib/small-picture";
import { emptyProjectsLine, pickTopFive } from "@/lib/showcase";
import type { PublicHearth } from "@/lib/sanitize";

// The Home page's projects, two ways: a list (picture, name, one line, the whole row opens
// the Hearth) and large picture cards. Both are in the page and ProjectsView's data-view
// shows one, so a visitor's remembered choice needs no second load and nothing jumps. The
// hidden one is display:none, so a screen reader and the Tab key meet each project once.
// What gets a row or a card is decided in lib/showcase.ts. The {" "} between neighbours keeps
// their words apart for a search engine; the layout does not draw it.
export default function Showcase({ hearths, unavailable = false }: { hearths: PublicHearth[]; unavailable?: boolean }) {
  const { projects, plain, cards } = pickTopFive(hearths, (h) => smallPicture(hearthLogo(h)));

  if (cards.length === 0) {
    return <p className="text-sm text-muted">{emptyProjectsLine(unavailable)}</p>;
  }
  return (
    <ProjectsView>
      <div className="group-data-[view=cards]/pv:hidden">
        <ul className="proj-list">
          {projects.map(({ hearth, companion, picture, story }) => (
            <li key={hearth.slug}>
              <Link href={`/c/${hearth.slug}`} className="proj-row">
                <span className="proj-pic" aria-hidden>
                  <SafePic src={picture} lazy><span className="no-pic pic-out"><Flame /></span></SafePic>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="proj-name">{hearth.name}</span>{" "}
                  <span className="proj-story">{story}</span>
                </span>
              </Link>{" "}
              {companion && (
                <Link href={`/c/${companion.slug}`} className="proj-also">
                  Also: {companion.name}
                </Link>
              )}
            </li>
          ))}
        </ul>
        {plain.length > 0 && (
          <p className="mt-6 flex flex-wrap items-center gap-x-4 text-muted">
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

      {/* Cards: a Hearth with no picture shows the flame instead. */}
      <ul className="hidden gap-x-6 gap-y-9 group-data-[view=cards]/pv:grid sm:grid-cols-2">
        {cards.map(({ hearth, companion, picture, story }) => (
          <li key={hearth.slug}>
            <Link href={`/c/${hearth.slug}`} className="proj-card block">
              <span className={`proj-card-pic ${picture ? "" : "no-pic"}`} aria-hidden>
                {picture ? (
                  <SafePic src={picture} lazy><span className="no-pic pic-out"><Flame /></span></SafePic>
                ) : (
                  <Flame />
                )}
              </span>
              <span className="proj-name">{hearth.name}</span>{" "}
              <span className="proj-story">{story}</span>
            </Link>{" "}
            {companion && (
              <Link href={`/c/${companion.slug}`} className="proj-also">
                Also: {companion.name}
              </Link>
            )}
          </li>
        ))}
      </ul>

      <p className="mt-6 text-lg">
        <Link href="/explore" className="inline-flex min-h-11 items-center text-accent hover:underline">
          See the projects on Explore
        </Link>
      </p>
    </ProjectsView>
  );
}
