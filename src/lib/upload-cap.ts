import { getServiceClient } from "@/lib/supabase/server";

// Per-Hearth daily upload cap (ORD-1374, Jose's review 3 Dec 2026). A Hearth owner can
// upload pictures from the Manage page; without a cap one owner account could fill the
// public storage bucket. Counted in Postgres, the way boosts are (lib/rate-limit.ts), in
// hearth_uploads (migration 0023), so the cap holds across server instances.
//
// Reserve first, then count: the route writes a row for this upload, counts the Hearth's
// rows inside the window (its own included) and takes its row back out when the count is
// over the cap. Concurrent uploads each see the others' rows, so a burst cannot slip past
// the cap between a count and an insert; at worst a burst at the edge refuses one upload
// too many.
//
// Fails CLOSED: any database error throws, and the route answers 500 rather than let an
// uncounted upload through.
export const HEARTH_UPLOAD_LIMIT = 10;
export const HEARTH_UPLOAD_WINDOW_MS = 24 * 60 * 60 * 1000; // a rolling day
export const HEARTH_UPLOADS_TABLE = "hearth_uploads";

export type UploadReservation = { ok: true; id: string } | { ok: false };

export async function reserveHearthUpload(hearthId: string, now = Date.now()): Promise<UploadReservation> {
  const supabase = getServiceClient();
  const { data: row, error: insertErr } = await supabase
    .from(HEARTH_UPLOADS_TABLE)
    .insert({ hearth_id: hearthId, created_at: new Date(now).toISOString() })
    .select("id")
    .single();
  if (insertErr) throw insertErr;
  const id = (row as { id?: string } | null)?.id;
  if (!id) throw new Error("hearth_uploads insert returned no id");

  // Read at most one row past the cap: enough to know the cap is passed.
  const since = new Date(now - HEARTH_UPLOAD_WINDOW_MS).toISOString();
  const { data: rows, error: countErr } = await supabase
    .from(HEARTH_UPLOADS_TABLE)
    .select("id")
    .eq("hearth_id", hearthId)
    .gt("created_at", since)
    .limit(HEARTH_UPLOAD_LIMIT + 1);
  if (countErr) {
    await releaseHearthUpload(id).catch(() => {});
    throw countErr;
  }
  if (((rows as unknown[] | null) ?? []).length > HEARTH_UPLOAD_LIMIT) {
    await releaseHearthUpload(id);
    return { ok: false };
  }
  return { ok: true, id };
}

// Give a reservation back: over the cap, or when storing the file failed, so a failed
// upload does not use up the Hearth's day.
export async function releaseHearthUpload(id: string): Promise<void> {
  const { error } = await getServiceClient().from(HEARTH_UPLOADS_TABLE).delete().eq("id", id);
  if (error) throw error;
}
