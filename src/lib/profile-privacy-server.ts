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
  visibilitySchema,
  type Relationship,
  type Visibility,
} from "@/lib/profile-privacy";
import { privacyRows, privateLabel, SUPPORTER } from "@/lib/backer-privacy-rows";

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

// How the viewer stands to each person, in four batched reads. A signed-out viewer is a
// stranger to everyone.
export async function relationships(viewer: string | null, ids: readonly string[]): Promise<Map<string, Relationship>> {
  const people = [...new Set(ids.filter(isPersonId))];
  const out = new Map<string, Relationship>(people.map((id) => [id, { ...STRANGER, isOwner: id === viewer }]));
  if (!viewer || people.length === 0) return out;
  const supabase = getServiceClient();
  const [outgoing, incoming, blockedByMe, blockedMe] = await Promise.all([
    supabase.from("follows").select("followee_id").eq("follower_id", viewer).in("followee_id", people),
    supabase.from("follows").select("follower_id").eq("followee_id", viewer).in("follower_id", people),
    supabase.from("user_blocks").select("blocked_id").eq("blocker_id", viewer).in("blocked_id", people),
    supabase.from("user_blocks").select("blocker_id").eq("blocked_id", viewer).in("blocker_id", people),
  ]);
  for (const r of [outgoing, incoming, blockedByMe, blockedMe]) if (r.error) throw r.error;
  const iFollow = new Set(((outgoing.data ?? []) as { followee_id: string }[]).map((r) => r.followee_id));
  const followsMe = new Set(((incoming.data ?? []) as { follower_id: string }[]).map((r) => r.follower_id));
  const blocked = new Set([
    ...((blockedByMe.data ?? []) as { blocked_id: string }[]).map((r) => r.blocked_id),
    ...((blockedMe.data ?? []) as { blocker_id: string }[]).map((r) => r.blocker_id),
  ]);
  for (const id of people) {
    out.set(id, {
      isOwner: id === viewer,
      isFriend: iFollow.has(id) && followsMe.has(id),
      blocked: blocked.has(id),
    });
  }
  return out;
}

type ProfileRow = { person_id: string; nickname: string | null; visibility: string };
type WalletRow = { person_id: string; address: string; visibility: string };

const BATCH = 200;

// The nicknames this viewer may see, by person id (nickname set, profile visible to them).
export async function visibleNicknames(viewer: string | null, ids: readonly string[]): Promise<Map<string, string>> {
  const people = [...new Set(ids.filter(isPersonId))];
  const out = new Map<string, string>();
  for (let i = 0; i < people.length; i += BATCH) {
    const batch = people.slice(i, i + BATCH);
    const { data, error } = await getServiceClient()
      .from("profiles")
      .select("person_id, nickname, visibility")
      .in("person_id", batch);
    if (error) throw error;
    const named = ((data ?? []) as ProfileRow[]).filter((p) => p.nickname);
    const rels = await relationships(viewer, named.map((p) => p.person_id));
    for (const p of named) {
      const level = asVisibility(p.visibility, DEFAULT_PROFILE_VISIBILITY);
      if (p.nickname && canSee(rels.get(p.person_id) ?? STRANGER, [level])) out.set(p.person_id, p.nickname);
    }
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
  viewer: string | null,
  ids: readonly string[],
  linked: ReadonlyMap<string, number> = new Map(),
): Promise<Map<string, string>> {
  const people = [...new Set(ids.filter(isPersonId))];
  const out = new Map<string, string>();
  for (const id of ids) if (!isPersonId(id)) out.set(id, id.startsWith("@") ? id : "a supporter");
  if (people.length === 0) return out;

  const supabase = getServiceClient();
  const [rels, profiles, wallets] = await Promise.all([
    relationships(viewer, people),
    supabase.from("profiles").select("person_id, nickname, visibility").in("person_id", people),
    supabase.from("wallet_visibility").select("person_id, address, visibility").in("person_id", people),
  ]);
  if (profiles.error) throw profiles.error;
  if (wallets.error) throw wallets.error;
  const profileOf = new Map(((profiles.data ?? []) as ProfileRow[]).map((p) => [p.person_id, p]));
  const walletLevel = new Map(
    ((wallets.data ?? []) as WalletRow[]).map((w) => [`${w.person_id}|${w.address}`, asVisibility(w.visibility, DEFAULT_WALLET_VISIBILITY)]),
  );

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
    const rel = rels.get(id) ?? STRANGER;
    const profile = profileOf.get(id);
    const profileLevel = asVisibility(profile?.visibility, DEFAULT_PROFILE_VISIBILITY);
    const nickname = profile?.nickname && canSee(rel, [profileLevel]) ? profile.nickname : null;
    // A wallet-session person is keyed by the wallet itself. That wallet shows only when
    // both the profile and the wallet's own setting let this viewer see it.
    const ownWallet = id.startsWith("0x") ? id : null;
    const level = ownWallet ? (walletLevel.get(`${id}|${ownWallet}`) ?? DEFAULT_WALLET_VISIBILITY) : DEFAULT_WALLET_VISIBILITY;
    const visibleWallet = ownWallet && canSee(rel, [profileLevel, level]) ? ownWallet : null;
    out.set(id, personLabel({ nickname, username: usernames.get(id) ?? null, fid: fidOf(id), visibleWallet }));
  }
  try {
    for (const row of (await privacyRows([...new Set(ids)])).values()) {
      if (row.private) out.set(row.backer_id, privateLabel(row));
    }
  } catch (err) {
    console.warn("profile-privacy: private-backer read failed, nobody is named", err);
    return new Map(ids.map((id) => [id, SUPPORTER]));
  }
  return out;
}

// The wallets the server can prove belong to this session: the signed-in wallet, plus
// the Farcaster custody and verified addresses for a FID. Null when the Farcaster read
// failed, so a caller can refuse instead of treating "unknown" as "none".
export async function ownedWallets(claims: SessionClaims): Promise<string[] | null> {
  const set = new Set<string>();
  const own = claims.address ? normalizeAddress(claims.address) : null;
  if (own) set.add(own);
  if (claims.fid) {
    const fromFarcaster = await getEthAddresses(claims.fid).catch(() => null);
    if (fromFarcaster === null) return null;
    for (const a of fromFarcaster) {
      const n = normalizeAddress(a);
      if (n) set.add(n);
    }
  }
  return [...set];
}
