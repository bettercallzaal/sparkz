import type { NextRequest, NextResponse } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { crossSiteCookie, mintSignedValue, readSignedValue } from "@/lib/session";

// Which account a phone gets notifications for (push_device_tokens, migration 0031).
//
// A phone keeps the same token when a different person signs in on it, so the row has to be
// released on sign-out and on an account change. Posting a token is not enough to release
// it, or anyone who learned a token could take it over. So registering also sets a signed,
// httpOnly cookie on that phone naming the row. Only that phone can hand the row back, and
// it still can after its session has expired.

export const DEVICE_COOKIE = "sparkz_push_device";
const DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 400; // the longest a browser keeps a cookie

// Phones and tablets per person. Registering one more drops the one not seen for longest.
export const MAX_DEVICES = 10;

type Held = { rowId: string; userId: string };

function heldDevice(req: NextRequest): Held | null {
  const value = readSignedValue(req.cookies.get(DEVICE_COOKIE)?.value);
  if (value?.kind !== "push-device" || typeof value.rowId !== "string" || typeof value.userId !== "string") return null;
  return { rowId: value.rowId, userId: value.userId };
}

export function setDeviceCookie(res: NextResponse, rowId: string, userId: string): void {
  const value = mintSignedValue({ kind: "push-device", rowId, userId }, DEVICE_COOKIE_MAX_AGE);
  if (value) res.cookies.set(DEVICE_COOKIE, value, crossSiteCookie(DEVICE_COOKIE_MAX_AGE));
}

export function clearDeviceCookie(res: NextResponse): void {
  res.cookies.set(DEVICE_COOKIE, "", crossSiteCookie(0));
}

async function deleteHeld(held: Held): Promise<void> {
  const { error } = await getServiceClient().from("push_device_tokens").delete().eq("id", held.rowId).eq("user_id", held.userId);
  if (error) throw new Error(error.message);
}

// Sign-out: forget this phone. Nothing to do when it never registered. Throws on a failed
// delete.
export async function releaseDevice(req: NextRequest): Promise<void> {
  const held = heldDevice(req);
  if (held) await deleteHeld(held);
}

// Account deletion: forget every phone registered under any of these keys.
export async function deleteDevicesOf(userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  const { error } = await getServiceClient().from("push_device_tokens").delete().in("user_id", userIds);
  if (error) throw error;
}

// Register this phone for userId. Returns the row id, or null when the token belongs to
// another account and this phone does not hold that registration.
export async function registerDevice(
  req: NextRequest,
  userId: string,
  token: string,
  platform: "ios" | "android",
): Promise<string | null> {
  const db = getServiceClient();
  const updatedAt = new Date().toISOString();

  // This phone was registered to someone else: release that first, so the token is free.
  const held = heldDevice(req);
  if (held && held.userId !== userId) await deleteHeld(held);

  let rowId: string | null = null;
  const { data: made, error: insertError } = await db
    .from("push_device_tokens")
    .insert({ user_id: userId, token, platform, updated_at: updatedAt })
    .select("id")
    .single();
  if (!insertError) {
    rowId = (made as { id: string }).id;
  } else {
    if (insertError.code !== "23505") throw insertError;
    // A token is only ever refreshed by the user it already belongs to. An upsert on token
    // would let a signed-in user who posts someone else's token take that row over.
    const { data, error } = await db
      .from("push_device_tokens")
      .update({ platform, updated_at: updatedAt })
      .eq("token", token)
      .eq("user_id", userId)
      .select("id");
    if (error) throw error;
    rowId = ((data ?? []) as { id: string }[])[0]?.id ?? null;
  }
  if (!rowId) return null;

  // The same phone with a new token: its old row would only be a dead one.
  if (held && held.userId === userId && held.rowId !== rowId) await deleteHeld(held);

  // Trimmed after the insert, not checked before it, so parallel requests cannot pass the
  // limit together: whichever finishes last sees every row.
  const { data: mine, error: listError } = await db
    .from("push_device_tokens")
    .select("id")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });
  if (listError) throw listError;
  const extra = ((mine ?? []) as { id: string }[]).map((r) => r.id).filter((id) => id !== rowId).slice(MAX_DEVICES - 1);
  if (extra.length > 0) {
    const { error } = await db.from("push_device_tokens").delete().in("id", extra);
    if (error) throw error;
  }
  return rowId;
}
