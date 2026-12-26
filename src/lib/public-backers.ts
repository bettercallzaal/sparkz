import { backerFid } from "./activity";
import { linkedBackerIds } from "./backer-ids";
import { getProfile } from "./hypersnap";
import { getServiceClient } from "./supabase/server";

// ORD-1710, Zaal 10 Dec 2026: Sparkz is not private by default. On public surfaces (the
// Hearth page Backers tab, the live activity feed) a backer shows by their Farcaster name.
// Private is opt-in: a person who turns it on shows as "user #N", a stable number per
// person, never a wallet, email or FID. A backer with no readable Farcaster name, and any
// raw identifier, stays "a supporter".

export const SUPPORTER = "a supporter";

export interface PrivacyRow {
  backer_id: string;
  private: boolean;
  public_number: number | null;
}

// Pure: the public label for one backer.
// privacy: this backer id's row, if any. name: the Farcaster username read for its
// verified FID (or the FID its account links to), never one the client sent.
export function publicBackerLabel(backerId: string, privacy: PrivacyRow | undefined, name: string | null): string {
  if (privacy?.private) {
    const n = Number(privacy.public_number);
    return Number.isSafeInteger(n) && n > 0 ? `user #${n}` : SUPPORTER;
  }
  if (name) return `@${name}`;
  if (backerId.startsWith("@")) return backerId; // a public @handle, as before
  return SUPPORTER;
}

const BATCH = 200; // keep each PostgREST .in() within the row limit and a practical URL size

async function privacyRows(ids: string[]): Promise<Map<string, PrivacyRow>> {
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

// Labels for many backer ids at once, each judged across all of that person's linked ids:
// private on any of them is private on all, under one number (the lowest). If the linked
// ids or the privacy rows can't be read, every backer shows as "a supporter" (fail closed:
// a private person is never named because a read failed).
export async function publicBackerLabels(backerIds: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(backerIds)];
  let linked: Map<string, string[]>;
  let rows: Map<string, PrivacyRow>;
  try {
    linked = await linkedBackerIds(ids);
    rows = await privacyRows([...new Set([...linked.values()].flat())]);
  } catch (err) {
    console.warn("public-backers: privacy read failed, every backer shows as 'a supporter'", err);
    return new Map(ids.map((id) => [id, SUPPORTER]));
  }
  const privacy = new Map<string, PrivacyRow>();
  const fidOf = new Map<string, number>();
  for (const id of ids) {
    const person = linked.get(id) ?? [id];
    const own = person.flatMap((other) => rows.get(other) ?? []);
    if (own.some((r) => r.private)) {
      const numbers = own.map((r) => Number(r.public_number)).filter((n) => Number.isSafeInteger(n) && n > 0);
      privacy.set(id, { backer_id: id, private: true, public_number: numbers.length ? Math.min(...numbers) : null });
      continue;
    }
    const fid = backerFid(id) ?? person.map(backerFid).find((f) => f !== null) ?? null;
    if (fid !== null) fidOf.set(id, fid);
  }
  const names = new Map<number, string>();
  await Promise.all(
    [...new Set(fidOf.values())].map(async (fid) => {
      const p = await getProfile(fid).catch(() => null);
      if (p?.username) names.set(fid, p.username);
    }),
  );
  return new Map(
    ids.map((id) => {
      const fid = fidOf.get(id);
      return [id, publicBackerLabel(id, privacy.get(id), fid === undefined ? null : names.get(fid) ?? null)];
    }),
  );
}
