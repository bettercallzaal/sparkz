import Link from "next/link";
import Flame from "./Flame";
import SafePic from "./SafePic";
import SparkCount from "./SparkCount";
import { smallPicture } from "@/lib/small-picture";
import type { ScArtist } from "@/lib/songchainn-feed";
import type { TorchRelative } from "@/lib/torches";
import "../torch.css";

// The Hearths an app lit, as a wall of big pictures, each opening its own Hearth. Ernest,
// 27 Dec 2026: the musicians live under SONGCHAINN, "when you click on songchainn then you see
// them", so its Hearth and its Torch page both show this. Most streamed first and largest when
// SONGCHAINN's feed answers; when it does not, everyone is still here, in name order.
export default function LitWall({
  lit: found,
  artists,
  glowing,
}: {
  lit: readonly TorchRelative[];
  artists: readonly ScArtist[] | null;
  /** Hearths with a song in today's top 10. */
  glowing: ReadonlySet<string>;
}) {
  const byHearth = new Map((artists ?? []).map((a) => [a.hearth_slug, a] as const));
  const lit = found
    .map((h) => ({ ...h, sc: byHearth.get(h.slug) ?? null }))
    .sort((a, b) => (b.sc?.plays ?? -1) - (a.sc?.plays ?? -1));
  return (
    <ul className="torch-wall">
      {lit.map((h, i) => {
        const picture = h.image ?? h.sc?.image ?? null;
        return (
          <li key={h.slug} style={{ animationDelay: `${Math.min(i, 12) * 60}ms` }}>
            <Link href={`/c/${h.slug}`} className={glowing.has(h.slug) ? "spark-glow" : ""}>
              <span className="torch-face" style={{ animationDelay: `${-i * 3}s` }}>
                {picture ? (
                  <SafePic src={(i > 1 ? smallPicture(picture) : null) ?? picture} lazy={i > 4}>
                    <Flame className="h-1/2 w-1/2" />
                  </SafePic>
                ) : (
                  <Flame className="h-1/2 w-1/2" />
                )}
              </span>
              <span className="torch-name">
                <b>{h.name}</b>
                {h.sc ? <SparkCount n={h.sc.plays} /> : null}
              </span>
              {glowing.has(h.slug) ? (
                <span className="torch-hot">
                  <Flame className="h-6 w-6 flame-live" />
                  <span className="sr-only">In today&apos;s top 10</span>
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
