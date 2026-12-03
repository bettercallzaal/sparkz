import { getServiceClient } from "@/lib/supabase/server";

// Per-Hearth daily upload cap (ORD-1374, Jose's review 3 Dec 2026). A Hearth owner can
// upload pictures from the Manage page; without a cap one owner account could fill the
// public storage bucket. Counted in Postgres, the way boosts are (lib/rate-limit.ts), in
// hearth_uploads (migration 0023), so the cap holds across server instances.
//
// Reserve first, then count: the route writes a row for this upload, counts the Hearth's
// rows inside the window (its own included) and takes its row back out when the count is
// over the cap. Concurrent uploads each see the others' rows, so a burst cannot slip past
// the cap between a count and an insert. The cost is at the edge: two uploads racing for
// the last slot can both count past the cap and both be refused, each told to wait for
// the oldest upload to age out. That errs toward refusing, it is rare for a picture
// upload, and it avoids a transaction the service client does not offer. Times come from
// the server clock, as the boost count's do; server clocks are NTP-synced, so the window
// edge can drift by well under a second, not by enough to admit a day's extra uploads.
//
// Fails CLOSED: any database error throws, and the route answers 500 rather than let an
// uncounted upload through.
export const HEARTH_UPLOAD_LIMIT = 10;
export const HEARTH_UPLOAD_WINDOW_MS = 24 * 60 * 60 * 1000; // a rolling day
export const HEARTH_UPLOADS_TABLE = "hearth_uploads";

// Refused: retryAfterSeconds is when the oldest counted upload leaves the window.
export type UploadReservation = { ok: true; id: string } | { ok: false; retryAfterSeconds: number };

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
  let counted: { id: string; created_at: string }[];
  try {
    const { data: rows, error: countErr } = await supabase
      .from(HEARTH_UPLOADS_TABLE)
      .select("id, created_at")
      .eq("hearth_id", hearthId)
      .gt("created_at", since)
      .order("created_at", { ascending: true })
      .limit(HEARTH_UPLOAD_LIMIT + 1);
    if (countErr) throw countErr;
    // No rows at all would mean our own reservation vanished: not a count to trust.
    if (!Array.isArray(rows)) throw new Error("hearth_uploads count returned no rows");
    counted = rows as { id: string; created_at: string }[];
  } catch (err) {
    await releaseOrLog(id);
    throw err;
  }
  if (counted.length > HEARTH_UPLOAD_LIMIT) {
    await releaseHearthUpload(id);
    const oldest = Date.parse(counted[0].created_at);
    const retryAfterSeconds = Number.isFinite(oldest)
      ? Math.max(1, Math.ceil((oldest + HEARTH_UPLOAD_WINDOW_MS - now) / 1000))
      : Math.ceil(HEARTH_UPLOAD_WINDOW_MS / 1000);
    return { ok: false, retryAfterSeconds };
  }
  return { ok: true, id };
}

// Give a reservation back: over the cap, or when storing the file failed, so a failed
// upload does not use up the Hearth's day.
export async function releaseHearthUpload(id: string): Promise<void> {
  const { error } = await getServiceClient().from(HEARTH_UPLOADS_TABLE).delete().eq("id", id);
  if (error) throw error;
}

// Release on an error path, where the original error is the one to report: a failed
// release is logged (the slot then stays used until it leaves the window), never thrown.
export async function releaseOrLog(id: string): Promise<void> {
  try {
    await releaseHearthUpload(id);
  } catch (err) {
    console.error("[sparkz:upload-cap] could not release reservation", id, err);
  }
}
