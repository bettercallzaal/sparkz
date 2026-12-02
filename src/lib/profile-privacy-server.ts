// ORD-1176 profile privacy, the server half: reads profiles, wallet_visibility (migration
// 0028), follows (0016) and user_blocks (0009) and applies the pure rules in
// lib/profile-privacy.ts. Service role only; never import from a client component.
import { getServiceClient } from "@/lib/supabase/server";
import type { SessionClaims } from "@/lib/session";
import { getEthAddresses, getProfile } from "@/lib/hypersnap";
import {
  DEFAULT_VISIBILITY,
  STRANGER,
  canSee,
  normalizeAddress,
  personLabel,
  visibilitySchema,
  type Relationship,
  type Visibility,
} from "@/lib/profile-privacy";

// A Sparkz person id: "fid:<n>", a lowercased 0x address or "acct:<uuid>". Handles and
// emails stored as backer ids are not people with settings.
export function isPersonId(id: string): boolean {
  return /^fid:[1-9]\d{0,9}$/.test(id) || /^0x[0-9a-f]{40}$/.test(id) || /^acct:[0-9a-f-]{36}$/.test(id);
}

function asVisibility(v: unknown): Visibility {
  const parsed = visibilitySchema.safeParse(v);
  return parsed.success ? parsed.data : DEFAULT_VISIBILITY;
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

// The label each backer id shows to this viewer (lib/profile-privacy.ts personLabel).
// Farcaster usernames come from the Hypersnap node for verified FIDs; a node that is down
// only means the next rule applies. Ids that are not people keep the old public mask:
// "@handle" as given, anything else "a supporter".
//
// linked: the Farcaster FID each account or wallet backer linked at sign-in (lib/activity.ts
// linkedFids). It names that backer only when this viewer may see them (profile level, and
// for a wallet the wallet's own level too); otherwise the backer stays "a supporter".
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
    ((wallets.data ?? []) as WalletRow[]).map((w) => [`${w.person_id}|${w.address}`, asVisibility(w.visibility)]),
  );

  // The linked Farcaster FID for an account or wallet person, only when privacy lets this
  // viewer see that person at all. Privacy wins over the linked name.
  const linkedFidIfVisible = (id: string): number | null => {
    const fid = linked.get(id);
    if (!fid || id.startsWith("fid:")) return null;
    const profileLevel = asVisibility(profileOf.get(id)?.visibility);
    const levels = id.startsWith("0x")
      ? [profileLevel, walletLevel.get(`${id}|${id}`) ?? DEFAULT_VISIBILITY]
      : [profileLevel];
    return canSee(rels.get(id) ?? STRANGER, levels) ? fid : null;
  };

  const usernames = new Map<string, string>();
  await Promise.all(
    people.map(async (id) => {
      const m = /^fid:(\d+)$/.exec(id);
      const fid = m ? Number(m[1]) : linkedFidIfVisible(id);
      if (fid === null) return;
      const p = await getProfile(fid).catch(() => null);
      if (p?.username) usernames.set(id, p.username);
    }),
  );

  for (const id of people) {
    const rel = rels.get(id) ?? STRANGER;
    const profile = profileOf.get(id);
    const profileLevel = asVisibility(profile?.visibility);
    const nickname = profile?.nickname && canSee(rel, [profileLevel]) ? profile.nickname : null;
    // A wallet-session person is keyed by the wallet itself. That wallet shows only when
    // both the profile and the wallet's own setting let this viewer see it.
    const ownWallet = id.startsWith("0x") ? id : null;
    const level = ownWallet ? (walletLevel.get(`${id}|${ownWallet}`) ?? DEFAULT_VISIBILITY) : DEFAULT_VISIBILITY;
    const visibleWallet = ownWallet && canSee(rel, [profileLevel, level]) ? ownWallet : null;
    const own = /^fid:(\d+)$/.exec(id);
    const fid = own ? Number(own[1]) : linkedFidIfVisible(id);
    out.set(id, personLabel({ nickname, username: usernames.get(id) ?? null, fid, visibleWallet }));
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
