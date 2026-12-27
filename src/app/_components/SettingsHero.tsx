import type { ReactNode } from "react";
import Flame from "./Flame";
import "../settings.css";

// The top of a settings page: whose settings these are, with their picture lit from below.
export default function SettingsHero({
  picture,
  name,
  line,
  round = false,
  children,
}: {
  picture: string | null;
  name: string;
  line?: ReactNode;
  round?: boolean;
  children?: ReactNode;
}) {
  return (
    <header className="set-hero">
      {picture && <span className="set-hero-back" style={{ backgroundImage: `url(${JSON.stringify(picture)})` }} aria-hidden />}
      <span className="set-hero-fire" aria-hidden />
      <span className="embers" data-live="true" aria-hidden>
        {[8, 19, 27, 41, 58, 69, 83, 94].map((left, i) => (
          <i key={left} style={{ left: `${left}%`, animationDelay: `${i * 0.7}s`, animationDuration: `${3 + (i % 3)}s` }} />
        ))}
      </span>
      <div className="set-hero-in">
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picture} alt="" className={`set-hero-pic ${round ? "rounded-full" : "rounded-3xl"}`} />
        ) : (
          <span className={`set-hero-pic set-nopic ${round ? "rounded-full" : "rounded-3xl"}`}>
            <Flame className="h-1/2 w-1/2" />
          </span>
        )}
        <div className="min-w-0">
          <h1>{name}</h1>
          {line && <p className="set-hero-line">{line}</p>}
          {children && <div className="set-hero-row">{children}</div>}
        </div>
      </div>
    </header>
  );
}
