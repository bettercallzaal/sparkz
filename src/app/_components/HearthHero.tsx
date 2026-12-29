import type { CSSProperties, ReactNode } from "react";
import Flame from "./Flame";
import SafePic from "./SafePic";
import { pictureShape, smallPicture } from "@/lib/small-picture";
import "../settings.css";
import "../hearth.css";

// The top of a Hearth page: its picture, lit from below, with its name and what it is.
// The glow sits in its own clipped layer so the Share and Report menus can open past the edge.
export default function HearthHero({
  picture,
  name,
  glowing = false,
  tools,
  children,
}: {
  picture: string | null;
  name: string;
  glowing?: boolean;
  /** Copy link and Report, kept in the corner. */
  tools?: ReactNode;
  children?: ReactNode;
}) {
  const shown = smallPicture(picture);
  return (
    <header className="hearth-hero">
      <span className="hearth-sky" aria-hidden>
        {picture && <span className="set-hero-back" style={{ backgroundImage: `url(${JSON.stringify(picture)})` }} />}
        <span className="set-hero-fire" />
        <span className="embers" data-live="true">
          {[6, 15, 23, 34, 47, 55, 66, 74, 86, 95].map((left, i) => (
            <i key={left} style={{ left: `${left}%`, animationDelay: `${i * 0.6}s`, animationDuration: `${3 + (i % 3)}s` }} />
          ))}
        </span>
      </span>
      <div className={`hearth-pic ${glowing ? "spark-glow" : ""}`} style={{ "--r": pictureShape(shown) } as CSSProperties}>
        {shown ? (
          <SafePic src={shown}>
            <Flame className="h-1/2 w-1/2" />
          </SafePic>
        ) : (
          <Flame className="h-1/2 w-1/2" />
        )}
      </div>
      <div className="hearth-words">
        <h1>{name}</h1>
        {children}
      </div>
      {tools && <div className="hearth-tools">{tools}</div>}
    </header>
  );
}
