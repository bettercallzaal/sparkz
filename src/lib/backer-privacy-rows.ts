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
