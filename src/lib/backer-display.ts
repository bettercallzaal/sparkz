// ORD-1710: the real name a backer shows under on a Hearth's Backers tab, or "a supporter".
//
// Why it said "a supporter": the Backers tab ran every backer_id through maskBacker, which
// shows only an "@handle" and hides FIDs, wallets and account ids (privacy by default, with
// no per-person choice and no profile join). This file is the join, behind a choice.
//
// A person is shown only when all of these hold:
//   1. they have not opted out (table backer_display, or show_as_backer = false on the boost);
//   2. their id is a Farcaster FID ("fid:<n>"), whose name is already public on Farcaster,
//      or a ZID profile was found for them (resolver hook below, off until ZID read lands);
//   3. the name that came back is not shaped like a wallet or an email.
// A boost made before this setting existed has no choice on it: it shows only where the
// Farcaster identity is already public (the FID in the verified session). Wallet and
// account ids never resolve to a name, so they stay "a supporter". The username the client
// sent with a boost (metadata.fc_username) is an unverified hint and is never used.
import { getProfile } from "@/lib/hypersnap";
import { httpsHref } from "@/lib/safe-href";
import { backerFid } from "@/lib/activity";
import { getServiceClient } from "@/lib/supabase/server";
import type { SessionClaims } from "@/lib/session";

export const HIDDEN_BACKER = "a supporter";

// How many newest backers get a profile lookup on one page view; the rest stay "a
// supporter" so a Hearth page never fans out to the node for hundreds of people.
export const MAX_NAMED_BACKERS = 50;

export type BackerProfile = {
  name: string;
  avatar: string | null;
  href: string | null;
  source: "zid" | "farcaster";
};

// Every key a person may be stored under, so the setting survives linking a wallet or a
// Farcaster account (the same set as boosterIds in PR 550, src/lib/boost-state.ts; swap to
// it once that merges).
export function personKeys(claims: SessionClaims | null): string[] {
  const keys: string[] = [];
  if (claims?.fid) keys.push(`fid:${claims.fid}`);
  if (claims?.address) keys.push(claims.address.toLowerCase());
  if (claims?.accountId) keys.push(`acct:${claims.accountId}`);
  return keys;
}

// Refuse a name shaped like a wallet, an email or a long id: any run of 25+ letters and
// digits, a 0x address, an ENS name, an "@" inside an email.
const PRIVATE_SHAPES: readonly RegExp[] = [/[A-Za-z0-9]{25,}/, /0x[0-9a-f]{40}/i, /[a-z0-9-]\.eth(?![a-z0-9])/i, /\S+@\S+\.\S+/];

export function looksPrivate(s: string): boolean {
  return PRIVATE_SHAPES.some((r) => r.test(s));
}

// The one decision. `setting` is the person's own saved choice (undefined when none).
export function mayShowBacker(
  row: { backer_id: string; metadata?: Record<string, unknown> | null },
  setting: boolean | undefined,
): boolean {
  if (setting !== undefined) return setting;
  const onBoost = row.metadata?.show_as_backer;
  if (onBoost === true) return true;
  if (onBoost === false) return false;
  // No choice recorded (an older boost): only an already-public Farcaster identity.
  return backerFid(row.backer_id) !== null;
}

// The profile to show for one allowed row, from a Farcaster record (read for the verified
// FID) and an optional ZID profile, which wins when there is one. null = "a supporter".
export function profileFor(
  zid: { name: string; avatar?: string | null; href?: string | null } | null | undefined,
  fc: { fid: number; username: string | null; display: string | null; pfp: string | null } | null | undefined,
): BackerProfile | null {
  if (zid && zid.name && !looksPrivate(zid.name)) {
    return { name: zid.name, avatar: httpsHref(zid.avatar), href: httpsHref(zid.href), source: "zid" };
  }
  if (!fc) return null;
  const handle = fc.username && !looksPrivate(fc.username) ? `@${fc.username}` : null;
  const display = fc.display && !looksPrivate(fc.display) ? fc.display : null;
  const name = display ?? handle;
  if (!name) return null;
  return {
    name,
    avatar: httpsHref(fc.pfp),
    href: fc.username && handle ? `https://farcaster.xyz/${encodeURIComponent(fc.username)}` : null,
    source: "farcaster",
  };
}

type BackerRow = { id: string; backer_id: string; metadata?: Record<string, unknown> | null };

export interface BackerProfileDeps {
  // person_id -> saved choice. Throws on a failed read (the caller fails closed).
  readSettings: (ids: string[]) => Promise<Map<string, boolean>>;
  fcProfile: (fid: number) => Promise<{ fid: number; username: string | null; display: string | null; pfp: string | null } | null>;
  // Not wired on main yet (ORD-1303 holds the ZID read). When it is, it must return only
  // a display name, an avatar and a link, never an address.
  zidProfile?: (backerId: string) => Promise<{ name: string; avatar?: string | null; href?: string | null } | null>;
}

export async function readBackerSettings(ids: string[]): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  if (ids.length === 0) return out;
  const { data, error } = await getServiceClient().from("backer_display").select("person_id, show_as_backer").in("person_id", ids);
  if (error) throw new Error(`backer_display read failed: ${error.message}`);
  for (const r of (data as { person_id: string; show_as_backer: boolean }[]) ?? []) out.set(r.person_id, r.show_as_backer);
  return out;
}

const defaultDeps: BackerProfileDeps = {
  readSettings: readBackerSettings,
  fcProfile: (fid) => getProfile(fid),
};

// Row id -> profile, for the rows that may show. Rows missing from the map read "a
// supporter". Fails CLOSED: a failed settings read shows nobody, never everybody.
export async function backerProfiles(rows: BackerRow[], deps: BackerProfileDeps = defaultDeps): Promise<Map<string, BackerProfile>> {
  const out = new Map<string, BackerProfile>();
  const window = rows.slice(0, MAX_NAMED_BACKERS);
  let settings: Map<string, boolean>;
  try {
    settings = await deps.readSettings([...new Set(window.map((r) => r.backer_id))]);
  } catch (err) {
    console.error("[sparkz:backer-display.read]", err);
    return out;
  }
  const fids = new Map<number, Awaited<ReturnType<BackerProfileDeps["fcProfile"]>>>();
  await Promise.all(
    window.map(async (r) => {
      if (!mayShowBacker(r, settings.get(r.backer_id))) return;
      const fid = backerFid(r.backer_id);
      let zid: Awaited<ReturnType<NonNullable<BackerProfileDeps["zidProfile"]>>> = null;
      if (deps.zidProfile) zid = await deps.zidProfile(r.backer_id).catch(() => null);
      if (fid !== null && !fids.has(fid)) fids.set(fid, await deps.fcProfile(fid).catch(() => null));
      const profile = profileFor(zid, fid !== null ? fids.get(fid) : null);
      if (profile) out.set(r.id, profile);
    }),
  );
  return out;
}
