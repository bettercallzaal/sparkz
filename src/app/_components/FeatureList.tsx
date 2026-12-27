import Link from "next/link";
import type { Feature, FeatureLink } from "@/lib/features";

// One feature link: internal paths use next/link, outside links open in a new tab.
export function FeatureAnchor({ link }: { link: FeatureLink }) {
  if (link.href.startsWith("/")) {
    return (
      <Link href={link.href}>
        {link.label}
      </Link>
    );
  }
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer">
      {link.label}
    </a>
  );
}

// The live features, one large line each. Used by /features; the look is in app/words.css.
export default function FeatureList({ features, heading = "h3" }: { features: readonly Feature[]; heading?: "h2" | "h3" }) {
  const H = heading;
  return (
    <ul className="tell" itemScope itemType="https://schema.org/ItemList">
      {features.map((f, i) => (
        <li
          key={f.id}
          id={f.id}
          itemProp="itemListElement"
          itemScope
          itemType="https://schema.org/ListItem"
        >
          <meta itemProp="position" content={String(i + 1)} />
          <H itemProp="name">{f.title}</H>
          <div>
            <p itemProp="description">{f.body}</p>
            <div className="tell-links">
              {f.links.map((l) => (
                <FeatureAnchor key={l.href + l.label} link={l} />
              ))}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
