import { getServiceClient } from "@/lib/supabase/server";

// Per-Hearth daily upload cap (ORD-1374, Jose's review 3 Dec 2026; shipped under ORD-2250).
// A Hearth owner can upload pictures from the Manage page; without a cap one owner account
// could fill the public storage bucket. Counted in Postgres (hearth_uploads, migration 0032),
// so the cap holds across server instances.
//
// One database call, reserve_hearth_upload, counts and inserts under a per-Hearth advisory
// lock and measures the window with the database clock, as join_waitlist_with_limits (0022)
// does for the waitlist. So a burst cannot slip past the cap, two uploads racing for the
// last slot get exactly one yes, and server clock drift does not move the window.
//
// Fails CLOSED: a database error or a result of the wrong shape throws, and the route
// answers 500 rather than let an uncounted upload through.
export const HEARTH_UPLOAD_LIMIT = 10;
export const HEARTH_UPLOAD_WINDOW_MS = 24 * 60 * 60 * 1000; // a rolling day
export const HEARTH_UPLOADS_TABLE = "hearth_uploads";
export const RESERVE_HEARTH_UPLOAD_FN = "reserve_hearth_upload";

// Refused: retryAfterSeconds is when the oldest counted upload leaves the window.
export type UploadReservation = { ok: true; id: string } | { ok: false; retryAfterSeconds: number };

export async function reserveHearthUpload(hearthId: string): Promise<UploadReservation> {
  const { data, error } = await getServiceClient().rpc(RESERVE_HEARTH_UPLOAD_FN, {
    p_hearth_id: hearthId,
    p_limit: HEARTH_UPLOAD_LIMIT,
    p_window_seconds: HEARTH_UPLOAD_WINDOW_MS / 1000,
  });
  if (error) throw error;
  // The function returns a table, so exactly one row must come back: none, or several,
  // means the result cannot be trusted and fails closed.
  if (!Array.isArray(data) || data.length !== 1) throw new Error("reserve_hearth_upload returned an invalid result");
  const row = data[0] as { id?: unknown; retry_after_seconds?: unknown } | null | undefined;
  // A yes carries an id and no retry time; a row with both is malformed and fails closed.
  if (row && typeof row.id === "string" && row.id && row.retry_after_seconds == null) return { ok: true, id: row.id };
  // A no carries a numeric retry time of at least a second and no id.
  const retry = row?.retry_after_seconds;
  if (row && row.id == null && typeof retry === "number" && Number.isFinite(retry) && retry >= 1) {
    return { ok: false, retryAfterSeconds: Math.ceil(retry) };
  }
  throw new Error("reserve_hearth_upload returned an invalid result");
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
