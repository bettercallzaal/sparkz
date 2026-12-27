import type { ReactNode } from "react";
import "../pages.css";
import "../words.css";

const idOf = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Terms and Privacy: large readable text, with the parts of the page listed beside it. */
export default function LawPage({
  title,
  updated,
  lead,
  sections,
  children,
}: {
  title: string;
  updated: string;
  lead: ReactNode;
  sections: { heading: string; body: string[] }[];
  children: ReactNode;
}) {
  return (
    <main className="pg pg-top">
      <h1>{title}</h1>
      <p className="pg-lead">{lead}</p>
      <p className="pg-small">Last updated {updated}.</p>
      <div className="law">
        <nav aria-label="On this page">
          {sections.map((s) => (
            <a key={s.heading} href={`#${idOf(s.heading)}`}>
              {s.heading}
            </a>
          ))}
        </nav>
        <div>
          {sections.map((s) => (
            <section key={s.heading} id={idOf(s.heading)}>
              <h2>{s.heading}</h2>
              {s.body.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </section>
          ))}
          <section>
            <p>{children}</p>
          </section>
        </div>
      </div>
    </main>
  );
}
