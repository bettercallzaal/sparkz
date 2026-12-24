// ORD-1176 profile privacy, the server half: reads profiles, wallet_visibility (migration
// 0038), follows (0016) and user_blocks (0009) and applies the pure rules in
// lib/profile-privacy.ts. Service role only; never import from a client component.
import { getServiceClient } from "@/lib/supabase/server";
import type { SessionClaims } from "@/lib/session";
import { getEthAddresses, getProfile } from "@/lib/hypersnap";
import {
  DEFAULT_PROFILE_VISIBILITY,
  DEFAULT_WALLET_VISIBILITY,
  STRANGER,
  canSee,
  normalizeAddress,
  personLabel,
  strictest,
  visibilitySchema,
  type Relationship,
  type Visibility,
} from "@/lib/profile-privacy";
import { personPrivateRow, privacyRows, privateLabel, SUPPORTER } from "@/lib/backer-privacy-rows";
import { linkedBackerIds } from "@/lib/backer-ids";
import { viewerIdentities } from "@/lib/blocked-by-owner";

// A Sparkz person id: "fid:<n>", a lowercased 0x address or "acct:<uuid>". Handles and
// emails stored as backer ids are not people with settings.
export function isPersonId(id: string): boolean {
  return /^fid:[1-9]\d{0,9}$/.test(id) || /^0x[0-9a-f]{40}$/.test(id) || /^acct:[0-9a-f-]{36}$/.test(id);
}

// A missing row takes the default; a stored value that does not parse is Private.
function asVisibility(v: unknown, missing: Visibility): Visibility {
  if (v === undefined || v === null) return missing;
  const parsed = visibilitySchema.safeParse(v);
  return parsed.success ? parsed.data : "private";
}

// Migration 0038 goes live by its own job, so the site can be up before the tables are.
// 42P01 is Postgres' "no such table"; PostgREST reports PGRST205.
export function isMissingTable(error: { code?: string } | null | undefined): boolean {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

// Every id of the signed-in person: the session's own and every sign-in linked to their
// Sparkz account. Settings and blocks are kept by id, so both work on the whole list.
// Empty when signed out. Throws when the linked ids cannot be read.
export async function personIds(claims: SessionClaims | null): Promise<string[]> {
  const mine = viewerIdentities(claims);
  if (mine.length === 0) return [];
  return [...new Set([...(await linkedBackerIds(mine)).values()].flat())];
}

// Who is looking: every id of one person, a single id, null when signed out, or "unknown"
// when their linked ids could not be read (then no nickname shows, since a block on one of
// the unread ids could not be checked).
export type Viewer = readonly string[] | string | null | "unknown";

export async function viewerIds(claims: SessionClaims | null): Promise<Viewer> {
  try {
    return await personIds(claims);
  } catch (err) {
    console.warn("profile-privacy: viewer's linked ids unread, no nickname shows", err);
    return "unknown";
  }
}

function idList(viewer: Viewer): string[] {
  if (viewer === null || viewer === "unknown") return [];
  return typeof viewer === "string" ? [viewer] : [...viewer];
}

const BATCH = 200;

function batches<T>(list: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += BATCH) out.push(list.slice(i, i + BATCH));
  return out;
}

// How the viewer stands to each person, in four batched reads. Both sides are whole
// people: a follow or a block on any of their ids counts. members: every id of each
// person asked about. A signed-out viewer is a stranger to everyone.
export async function relationships(
  viewer: Viewer,
  members: ReadonlyMap<string, readonly string[]>,
): Promise<Map<string, Relationship>> {
  const me = idList(viewer);
  const mine = new Set(me);
  const out = new Map<string, Relationship>(
    [...members].map(([id, person]) => [id, { ...STRANGER, isOwner: person.some((p) => mine.has(p)) }]),
  );
  if (me.length === 0 || out.size === 0) return out;
  const supabase = getServiceClient();
  const iFollow = new Set<string>();
  const followsMe = new Set<string>();
  const blocked = new Set<string>();
  for (const batch of batches([...new Set([...members.values()].flat())])) {
    const [outgoing, incoming, blockedByMe, blockedMe] = await Promise.all([
      supabase.from("follows").select("followee_id").in("follower_id", me).in("followee_id", batch),
      supabase.from("follows").select("follower_id").in("followee_id", me).in("follower_id", batch),
      supabase.from("user_blocks").select("blocked_id").in("blocker_id", me).in("blocked_id", batch),
      supabase.from("user_blocks").select("blocker_id").in("blocked_id", me).in("blocker_id", batch),
    ]);
    for (const r of [outgoing, incoming, blockedByMe, blockedMe]) if (r.error) throw r.error;
    for (const r of (outgoing.data ?? []) as { followee_id: string }[]) iFollow.add(r.followee_id);
    for (const r of (incoming.data ?? []) as { follower_id: string }[]) followsMe.add(r.follower_id);
    for (const r of (blockedByMe.data ?? []) as { blocked_id: string }[]) blocked.add(r.blocked_id);
    for (const r of (blockedMe.data ?? []) as { blocker_id: string }[]) blocked.add(r.blocker_id);
  }
  for (const [id, person] of members) {
    out.set(id, {
      ...(out.get(id) ?? STRANGER),
      isFriend: person.some((p) => iFollow.has(p)) && person.some((p) => followsMe.has(p)),
      blocked: person.some((p) => blocked.has(p)),
    });
  }
  return out;
}

export type ProfileRow = { person_id: string; nickname: string | null; visibility: string; updated_at?: string | null };
export type WalletRow = { person_id: string; address: string; visibility: string };

// The rows saved under any of these ids. No table yet (before 0038) reads as no rows.
export async function profileRows(ids: readonly string[]): Promise<ProfileRow[]> {
  const out: ProfileRow[] = [];
  for (const batch of batches(ids)) {
    const { data, error } = await getServiceClient()
      .from("profiles")
      .select("person_id, nickname, visibility, updated_at")
      .in("person_id", batch);
    if (isMissingTable(error)) return [];
    if (error) throw error;
    out.push(...((data ?? []) as ProfileRow[]));
  }
  return out;
}

export async function walletRows(ids: readonly string[]): Promise<WalletRow[]> {
  const out: WalletRow[] = [];
  for (const batch of batches(ids)) {
    const { data, error } = await getServiceClient()
      .from("wallet_visibility")
      .select("person_id, address, visibility")
      .in("person_id", batch);
    if (isMissingTable(error)) return [];
    if (error) throw error;
    out.push(...((data ?? []) as WalletRow[]));
  }
  return out;
}

// One person's profile from the rows under all their ids (they may have saved under one
// sign-in before linking another): the newest nickname, and the strictest visibility.
export function mergeProfile(rows: readonly ProfileRow[]): { nickname: string | null; holder: string | null; visibility: Visibility } {
  const named = rows.filter((r) => r.nickname).sort((a, b) => String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")));
  return {
    nickname: named[0]?.nickname ?? null,
    holder: named[0]?.person_id ?? null, // the id whose row carries it
    visibility: rows.length
      ? strictest(rows.map((r) => asVisibility(r.visibility, DEFAULT_PROFILE_VISIBILITY)))
      : DEFAULT_PROFILE_VISIBILITY,
  };
}

// The strictest level saved for this wallet under any of the person's ids.
export function walletLevel(rows: readonly WalletRow[], address: string): Visibility {
  const own = rows.filter((r) => r.address === address);
  return own.length ? strictest(own.map((r) => asVisibility(r.visibility, DEFAULT_WALLET_VISIBILITY))) : DEFAULT_WALLET_VISIBILITY;
}

// Each person asked about with every id that is theirs.
function membersOf(people: readonly string[], linked: ReadonlyMap<string, readonly string[]>): Map<string, string[]> {
  return new Map(people.map((id) => [id, [...new Set([id, ...(linked.get(id) ?? [])])].filter(isPersonId)]));
}

// The nicknames this viewer may see, by person id (nickname set, profile visible to them).
// linked: every id of each person, when the caller has already read it.
export async function visibleNicknames(
  viewer: Viewer,
  ids: readonly string[],
  linked?: ReadonlyMap<string, readonly string[]>,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const people = [...new Set(ids.filter(isPersonId))];
  if (viewer === "unknown" || people.length === 0) return out;
  const members = membersOf(people, linked ?? (await linkedBackerIds(people)));
  const rows = await profileRows([...new Set([...members.values()].flat())]);
  if (rows.length === 0) return out;
  const rels = await relationships(viewer, members);
  for (const [id, person] of members) {
    const profile = mergeProfile(rows.filter((r) => person.includes(r.person_id)));
    if (profile.nickname && canSee(rels.get(id) ?? STRANGER, [profile.visibility])) out.set(id, profile.nickname);
  }
  return out;
}

// The label each backer id shows to this viewer (lib/profile-privacy.ts personLabel).
// Farcaster usernames come from the Hypersnap node for verified FIDs; a node that is down
// only means the next rule applies. Ids that are not people keep the old public mask:
// "@handle" as given, anything else "a supporter".
// This is the owner's view (activity, Manage backers); public lists use
// public-backers.ts, which never shows a wallet or FID. A private backer (ORD-1710) is
// "user #N" here too, and if that setting cannot be read nobody is named.
// linked: FIDs for account and wallet ids (lib/activity.ts linkedFids).
export async function personLabels(
  viewer: Viewer,
  ids: readonly string[],
  linked: ReadonlyMap<string, number> = new Map(),
): Promise<Map<string, string>> {
  const people = [...new Set(ids.filter(isPersonId))];
  const out = new Map<string, string>();
  for (const id of ids) if (!isPersonId(id)) out.set(id, id.startsWith("@") ? id : "a supporter");
  if (people.length === 0) return out;

  let same: Map<string, string[]>;
  try {
    same = await linkedBackerIds(people);
  } catch (err) {
    console.warn("profile-privacy: linked ids unread, nobody is named", err);
    return new Map(ids.map((id) => [id, SUPPORTER]));
  }
  const members = membersOf(people, same);
  const all = [...new Set([...members.values()].flat())];
  let rels: Map<string, Relationship>;
  let profiles: ProfileRow[];
  let wallets: WalletRow[];
  try {
    [rels, profiles, wallets] = await Promise.all([relationships(viewer, members), profileRows(all), walletRows(all)]);
  } catch (err) {
    console.warn("profile-privacy: settings unread, nobody is named", err);
    return new Map(ids.map((id) => [id, SUPPORTER]));
  }

  const fidOf = (id: string): number | null => {
    const m = /^fid:(\d+)$/.exec(id);
    return m ? Number(m[1]) : (linked.get(id) ?? null);
  };
  const usernames = new Map<string, string>();
  await Promise.all(
    people.map(async (id) => {
      const fid = fidOf(id);
      if (fid === null) return;
      const p = await getProfile(fid).catch(() => null);
      if (p?.username) usernames.set(id, p.username);
    }),
  );

  for (const id of people) {
    const person = members.get(id) ?? [id];
    const rel = rels.get(id) ?? STRANGER;
    const profile = mergeProfile(profiles.filter((r) => person.includes(r.person_id)));
    const nickname = viewer !== "unknown" && profile.nickname && canSee(rel, [profile.visibility]) ? profile.nickname : null;
    // A wallet-session person is keyed by the wallet itself. That wallet shows only when
    // both the profile and the wallet's own setting let this viewer see it.
    const ownWallet = id.startsWith("0x") ? id : null;
    const level = ownWallet ? walletLevel(wallets.filter((w) => person.includes(w.person_id)), ownWallet) : DEFAULT_WALLET_VISIBILITY;
    const visibleWallet = ownWallet && viewer !== "unknown" && canSee(rel, [profile.visibility, level]) ? ownWallet : null;
    out.set(id, personLabel({ nickname, username: usernames.get(id) ?? null, fid: fidOf(id), visibleWallet }));
  }
  try {
    const rows = await privacyRows([...new Set([...ids, ...all])]);
    for (const id of new Set(ids)) {
      const hidden = personPrivateRow(id, members.get(id) ?? [id], rows);
      if (hidden) out.set(id, privateLabel(hidden));
    }
  } catch (err) {
    console.warn("profile-privacy: private-backer read failed, nobody is named", err);
    return new Map(ids.map((id) => [id, SUPPORTER]));
  }
  return out;
}

// The wallets the server can prove belong to this person: the signed-in wallet, every
// wallet linked to their account (ids, from personIds: each was signed for), and the
// Farcaster custody and verified addresses of each of their FIDs. Null when a Farcaster
// read failed, so a caller can refuse instead of treating "unknown" as "none".
export async function ownedWallets(claims: SessionClaims, ids: readonly string[]): Promise<string[] | null> {
  const set = new Set<string>();
  const own = claims.address ? normalizeAddress(claims.address) : null;
  if (own) set.add(own);
  const fids = new Set<number>(claims.fid ? [claims.fid] : []);
  for (const id of ids) {
    const wallet = normalizeAddress(id);
    if (wallet) set.add(wallet);
    const fid = /^fid:(\d+)$/.exec(id);
    if (fid) fids.add(Number(fid[1]));
  }
  for (const fid of fids) {
    const fromFarcaster = await getEthAddresses(fid).catch(() => null);
    if (fromFarcaster === null) return null;
    for (const a of fromFarcaster) {
      const n = normalizeAddress(a);
      if (n) set.add(n);
    }
  }
  return [...set];
}
