import Link from "next/link";
import Avatar from "./Avatar";
import type { Hearth, HearthType } from "@/lib/supabase/types";
import { hearthLogo } from "@/lib/hearth-logo";
import { StagePill } from "./HearthContextPanel";
import { readContext } from "@/lib/hearth-context";
import FollowButton from "./FollowButton";

const TYPE_LABEL: Record<HearthType, string> = {
  creator: "Creator",
  culture: "Culture",
  oss: "Open source",
  meme: "Meme",
};

// The Home page's showcase: the featured ZAO Hearths as large cards, each with one way
// in (open it) and one way to help (back it, which lands on the Hearth's Boost tab).
export default function Showcase({
  featured,
  others,
}: {
  featured: Omit<Hearth, "owner_wallet">[];
  others: number;
}) {
  if (featured.length === 0) {
    return (
      <p className="text-sm text-muted">
        Hearths are spinning up. Check back soon.
      </p>
    );
  }
  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2">
        {featured.map((c, i) => {
          const ctx = readContext(c.metadata);
          // The first Hearth leads: full width, bigger logo, more of its story, so the
          // page is not a grid of same-size cards (desk #249, doc 2111 "break the grid").
          const lead = i === 0;
          return (
            <li
              key={c.id}
              className={`flex flex-col rounded-xl border bg-card p-5 ${
                lead ? "border-accent/50 sm:col-span-2 sm:p-6" : "border-border"
              }`}
            >
              <Link href={`/c/${c.slug}`} className="flex items-center gap-3">
                <Avatar
                  name={c.name}
                  image={hearthLogo(c)}
                  className={lead ? "h-16 w-16 text-2xl" : "h-12 w-12 text-lg"}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-lg font-semibold leading-tight">
                      {c.name}
                    </span>
                    {ctx.stage && <StagePill stage={ctx.stage} />}
                  </div>
                  <div className="text-xs uppercase tracking-wide text-muted">
                    {TYPE_LABEL[c.type]}
                  </div>
                </div>
              </Link>
              {c.bio && (
                <p className={`mt-3 text-muted ${lead ? "line-clamp-5 text-base" : "line-clamp-3 text-sm"}`}>{c.bio}</p>
              )}
              {ctx.needs.length > 0 && (
                <p className="mt-2 text-sm">
                  <span className="font-medium text-accent">Needs: </span>
                  {ctx.needs.slice(0, 2).join(", ")}
                  {ctx.needs.length > 2
                    ? ` and ${ctx.needs.length - 2} more`
                    : ""}
                </p>
              )}
              <div className="flex-1" />
              <div className="mt-4 flex gap-2">
                <Link
                  href={`/c/${c.slug}`}
                  className="btn-spark rounded-lg px-4 py-2 text-sm"
                >
                  Open
                </Link>
                <Link
                  href={`/c/${c.slug}#boost`}
                  className="rounded-lg border border-border px-4 py-2 text-sm hover:border-accent"
                >
                  Back it
                </Link>
                <FollowButton fid={c.owner_fid} />
              </div>
            </li>
          );
        })}
      </ul>
      {others > 0 && (
        <p className="mt-4 text-sm">
          <Link href="/explore" className="text-accent hover:underline">
            See all {featured.length + others} Hearths -&gt;
          </Link>
        </p>
      )}
    </>
  );
}
