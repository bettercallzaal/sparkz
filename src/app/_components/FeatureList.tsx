import Link from "next/link";
import type { Feature, FeatureLink } from "@/lib/features";

// One feature link: internal paths use next/link, outside links open in a new tab.
export function FeatureAnchor({ link }: { link: FeatureLink }) {
  const cls = "text-sm text-accent hover:underline";
  if (link.href.startsWith("/")) {
    return (
      <Link href={link.href} className={cls}>
        {link.label}
      </Link>
    );
  }
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer" className={cls}>
      {link.label}
    </a>
  );
}

// The live features as a grid of short cards. Used by the home page and /features.
export default function FeatureList({ features, heading = "h3" }: { features: readonly Feature[]; heading?: "h2" | "h3" }) {
  const H = heading;
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" itemScope itemType="https://schema.org/ItemList">
      {features.map((f, i) => (
        <li
          key={f.id}
          id={f.id}
          className="scroll-mt-20 rounded-xl border border-border p-4"
          itemProp="itemListElement"
          itemScope
          itemType="https://schema.org/ListItem"
        >
          <meta itemProp="position" content={String(i + 1)} />
          <H itemProp="name" className="font-semibold">{f.title}</H>
          <p itemProp="description" className="mt-1 text-sm text-muted">{f.body}</p>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
            {f.links.map((l) => (
              <FeatureAnchor key={l.href + l.label} link={l} />
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
