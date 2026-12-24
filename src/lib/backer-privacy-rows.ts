import { getServiceClient } from "./supabase/server";

// ORD-1710 "private backer" rows (migration 0028), read by the public labels
// (public-backers.ts) and the owner's labels (profile-privacy-server.ts).

export interface PrivacyRow {
  backer_id: string;
  private: boolean;
  public_number: number | null;
}

// What shows when a backer may not be named.
export const SUPPORTER = "a supporter";

// What a private backer shows as.
export function privateLabel(row: PrivacyRow): string {
  const n = Number(row.public_number);
  return Number.isSafeInteger(n) && n > 0 ? `user #${n}` : SUPPORTER;
}

const BATCH = 200; // keep each PostgREST .in() within the row limit and a practical URL size

export async function privacyRows(ids: string[]): Promise<Map<string, PrivacyRow>> {
  const out = new Map<string, PrivacyRow>();
  for (let i = 0; i < ids.length; i += BATCH) {
    const { data, error } = await getServiceClient()
      .from("backer_privacy")
      .select("backer_id, private, public_number")
      .in("backer_id", ids.slice(i, i + BATCH));
    if (error) throw error;
    for (const row of (data as PrivacyRow[] | null) ?? []) out.set(row.backer_id, row);
  }
  return out;
}

// One person's private setting across all their linked ids (lib/backer-ids.ts): private on
// any of them is private on all, under one number (the lowest). Null when not private.
export function personPrivateRow(
  id: string,
  members: readonly string[],
  rows: ReadonlyMap<string, PrivacyRow>,
): PrivacyRow | null {
  const own = members.flatMap((other) => rows.get(other) ?? []);
  if (!own.some((r) => r.private)) return null;
  const numbers = own.map((r) => Number(r.public_number)).filter((n) => Number.isSafeInteger(n) && n > 0);
  return { backer_id: id, private: true, public_number: numbers.length ? Math.min(...numbers) : null };
}
