import { hearthLogo } from "@/lib/hearth-logo";
import { smallPicture } from "@/lib/small-picture";
import { loadPublicHearthsResult } from "@/lib/public-hearths";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";
import { viewerOwnersWhoBlocked } from "@/lib/blocked-by-owner-viewer";
import { unionSets } from "@/lib/blocked-by-owner";
import { isProjectHearth } from "@/lib/partner-songchainn";
import SafePic from "./SafePic";
import "../pages.css";

// The projects on Sparkz drifting past, beside a page that has little to show of
// its own. It is only a picture: a read that fails leaves it out, never the page. Hearths of
// owners blocked in either direction are left out, as in every other list.
async function pictures(): Promise<string[]> {
  try {
    const [blockedByMe, blockedBy] = await Promise.all([viewerBlockedOwners(), viewerOwnersWhoBlocked()]);
    const { hearths } = await loadPublicHearthsResult(undefined, unionSets(blockedByMe, blockedBy), isProjectHearth);
    return hearths.flatMap((h) => smallPicture(hearthLogo(h)) ?? []);
  } catch (err) {
    console.error("[sparkz:drift]", err);
    return [];
  }
}

/** `across`: one wide row for a page with no column to spare. */
export default async function HearthDrift({ across = false }: { across?: boolean }) {
  const found = await pictures();
  if (found.length < 6) return null;
  // Newest and oldest take turns, so a run of Hearths opened together is mixed with the rest.
  const half = Math.ceil(found.length / 2);
  const all = found.slice(0, half).flatMap((src, i) => (found[half + i] ? [src, found[half + i]] : [src]));
  const lanes = across ? [all] : [all.filter((_, i) => i % 4 === 0 || i % 4 === 3), all.filter((_, i) => i % 4 === 1 || i % 4 === 2)];
  return (
    <div className={across ? "drift drift-across" : "drift"} aria-hidden>
      {lanes.map((lane, l) => (
        <div key={l} className="drift-lane">
          {[...lane, ...lane].map((src, i) => (
            <SafePic key={i} src={src} lazy>{null}</SafePic>
          ))}
        </div>
      ))}
    </div>
  );
}
