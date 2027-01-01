import type { SeasonPerson } from "@/lib/zabal-gamez-season-1";

// The people who entered a season, each with what they made. Same rows as the Hearth's links.
export default function SeasonPeople({ people }: { people: readonly SeasonPerson[] }) {
  if (people.length === 0) return null;
  return (
    <section className="mb-10" aria-labelledby="season-1">
      <h2 id="season-1">Season 1</h2>
      <p className="mt-2 text-muted">The people who entered ZABAL Gamez in 2026, and what they made.</p>
      <ul className="hearth-links">
        {people.map((p) => {
          const row = (
            <>
              <b className="min-w-0 font-medium">
                {p.name}
                {p.champion && <small className="block text-sm font-normal text-accent">{p.champion} champion</small>}
              </b>
              <span className="text-right">{p.project}</span>
            </>
          );
          return (
            <li key={p.handle}>
              {p.href ? (
                <a href={p.href} target="_blank" rel="noreferrer">
                  {row}
                </a>
              ) : (
                <p>{row}</p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
