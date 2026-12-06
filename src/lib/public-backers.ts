import { backerFid, farcasterBackerNames } from "@/lib/activity";
import { BACKER_NAMES_START, backerName } from "@/lib/backer-name";
import { getServiceClient } from "@/lib/supabase/server";
import type { HearthBacker } from "@/lib/supabase/types";

type Backer = Pick<HearthBacker, "id" | "kind" | "backer_id" | "created_at">;
type Visibility = { backer_id: string; show_as_backer: boolean | null };

export async function loadPublicBackers(
  backers: readonly Backer[],
  blocked: ReadonlySet<string>,
): Promise<{ id: string; kind: Backer["kind"]; label: string }[]> {
  const visibleBoostIds = [...new Set(backers
    .filter((b) => b.kind === "boost" && !blocked.has(b.backer_id) && backerFid(b.backer_id) !== null)
    .map((b) => b.backer_id))];
  const settings = new Map<string, boolean | null>();
  // Keep each PostgREST query within the row limit and a practical URL size.
  const batchSize = 200;
  for (let offset = 0; offset < visibleBoostIds.length; offset += batchSize) {
    const { data, error } = await getServiceClient().from("backer_visibility")
      .select("backer_id, show_as_backer")
      .in("backer_id", visibleBoostIds.slice(offset, offset + batchSize));
    if (error) throw error;
    for (const row of data as Visibility[]) settings.set(row.backer_id, row.show_as_backer);
  }

  const names = await farcasterBackerNames(visibleBoostIds.filter((id) => settings.get(id) !== false));

  return backers.flatMap((b) => {
    const fid = b.kind === "boost" ? backerFid(b.backer_id) : null;
    const label = backerName(
      b, settings.get(b.backer_id) ?? null, fid === null ? null : names.get(fid) ?? null,
      BACKER_NAMES_START, blocked.has(b.backer_id),
    );
    return label === null ? [] : [{ id: b.id, kind: b.kind, label }];
  });
}
