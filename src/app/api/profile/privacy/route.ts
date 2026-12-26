import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { sessionClaims } from "@/lib/session";
import { memoryLimitHit } from "@/lib/memory-limit";
import { viewerIdentity } from "@/lib/moderation";
import { privateNoStore } from "@/lib/blocked-by-owner";
import { getProfile, usernameOwner } from "@/lib/hypersnap";
import { backerFid } from "@/lib/activity";
import { forbidCrossSite, ok, serverError, zodError } from "@/lib/http";
import {
  isMissingTable,
  mergeProfile,
  ownedWallets,
  personIds,
  walletLevel,
  type ProfileRow,
  type WalletRow,
} from "@/lib/profile-privacy-server";
import {
  looksLikeEns,
  nicknameKey,
  nicknameSchema,
  normalizeAddress,
  usernameLookalikes,
  visibilitySchema,
} from "@/lib/profile-privacy";

export const dynamic = "force-dynamic";

// /api/profile/privacy - the signed-in person's own privacy settings (ORD-1176, migration
// 0038): nickname, who sees the profile, and who sees each wallet. Only ever the caller's
// own: the person id comes from the verified session, never from the request. A person
// with no saved row reads as the defaults: no nickname, profile Public, every wallet
// Private. Wallet addresses go only to their owner, here, so the settings can name them.
// A person is every sign-in linked to their account: settings are read across all of those
// ids and saved to all of them, so linking another sign-in does not lose or loosen them.

const signedOut = () => NextResponse.json({ ok: false, error: "Sign in to change your privacy" }, { status: 401 });
const refuse = (error: string, status: number) => privateNoStore(NextResponse.json({ ok: false, error }, { status }));
const notReady = () => refuse("Privacy settings are not ready yet. Try again in a few minutes.", 503);

const bodySchema = z
  .object({
    nickname: nicknameSchema.nullable().optional(),
    visibility: visibilitySchema.optional(),
    wallets: z
      .array(z.object({ address: z.string().max(64), visibility: visibilitySchema }).strict())
      .max(20)
      .optional(),
  })
  .strict();

// ids: every id of the caller. Throws the database error, including "no such table".
async function savedRows(ids: string[]) {
  const supabase = getServiceClient();
  const [profiles, wallets] = await Promise.all([
    supabase.from("profiles").select("person_id, nickname, visibility, updated_at").in("person_id", ids),
    supabase.from("wallet_visibility").select("person_id, address, visibility").in("person_id", ids),
  ]);
  if (profiles.error) throw profiles.error;
  if (wallets.error) throw wallets.error;
  return { profiles: (profiles.data ?? []) as ProfileRow[], wallets: (wallets.data ?? []) as WalletRow[] };
}

async function readSettings(ids: string[], owned: string[] | null) {
  const rows = await savedRows(ids);
  const profile = mergeProfile(rows.profiles);
  return {
    nickname: profile.nickname,
    visibility: profile.visibility,
    // Only wallets the server can prove are the caller's. Null when the Farcaster read
    // failed: the page says so instead of showing an empty list as "no wallets".
    wallets: owned === null ? null : owned.map((address) => ({ address, visibility: walletLevel(rows.wallets, address) })),
  };
}

const NICKNAME_LIMIT = 30;
const NICKNAME_WINDOW_MS = 10 * 60 * 1000;

// Whether a nickname is free for this person: it does not look like a name saved by someone
// else, an ENS name or another person's Farcaster username. Null when it is; otherwise the
// answer to send.
async function refusedNickname(nickname: string, ids: string[]) {
  const { data, error } = await getServiceClient()
    .from("profiles")
    .select("person_id")
    .eq("nickname_key", nicknameKey(nickname))
    .limit(ids.length + 1);
  if (error) throw error;
  if (((data ?? []) as { person_id: string }[]).some((r) => !ids.includes(r.person_id))) {
    return refuse("That nickname is taken.", 409);
  }
  // The caller's own Farcaster username, exactly, is always theirs to use.
  const fids = ids.flatMap((id) => backerFid(id) ?? []);
  for (const fid of fids) {
    if ((await getProfile(fid))?.username?.toLowerCase() === nickname.toLowerCase()) return null;
  }
  // An ENS name is somebody's identity.
  if (looksLikeEns(nickname)) {
    return refuse("A nickname cannot be an ENS name unless it is your Farcaster username.", 409);
  }
  const owners = await Promise.all(usernameLookalikes(nickname).map((name) => usernameOwner(name)));
  if (owners.some((o) => typeof o === "number" && !fids.includes(o))) {
    return refuse("That is too close to someone else's Farcaster username.", 409);
  }
  // A lookup that failed does not mean the name is free.
  if (owners.includes("unknown")) return refuse("Could not check that name right now. Try again.", 503);
  return null;
}

// Writes the profile to every id of the person. The nickname sits on one row only: the row
// that already has a name reading the same, else the caller's own; when no nickname is
// given, the row with the current one. Every other row is cleared, oldest first. A kept or
// new nickname is written before that and a removed one is cleared after it, so an older
// nickname cannot come back, not even when a write fails.
async function saveProfile(me: string, ids: string[], nickname: string | null | undefined, visibility: string | undefined) {
  const supabase = getServiceClient();
  const rows = (await savedRows(ids)).profiles;
  const current = mergeProfile(rows);
  const level = visibility ?? current.visibility;
  const existing = new Set(rows.map((r) => r.person_id));
  const now = new Date().toISOString();
  const none = { nickname: null, nickname_key: null };
  const sameName = nickname ? rows.find((r) => r.nickname && nicknameKey(r.nickname) === nicknameKey(nickname)) : undefined;
  const holder = nickname == null ? (current.holder ?? me) : (sameName?.person_id ?? me);
  const age = (id: string) => Date.parse(rows.find((r) => r.person_id === id)?.updated_at ?? "") || 0;
  const others = ids.filter((id) => id !== holder).sort((a, b) => age(a) - age(b));
  for (const id of nickname === null ? [...others, holder] : [holder, ...others]) {
    const changes: Record<string, unknown> = { visibility: level, updated_at: now };
    if (id !== holder) Object.assign(changes, none);
    else if (nickname !== undefined) Object.assign(changes, nickname === null ? none : { nickname, nickname_key: nicknameKey(nickname) });
    const write = existing.has(id)
      ? await supabase.from("profiles").update(changes).eq("person_id", id)
      : await supabase.from("profiles").insert({ person_id: id, ...none, ...changes });
    if (write.error) return write.error;
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const claims = sessionClaims(req);
    if (!claims || !viewerIdentity(claims)) return privateNoStore(signedOut());
    const ids = await personIds(claims);
    return privateNoStore(ok(await readSettings(ids, await ownedWallets(claims, ids))));
  } catch (err) {
    if (isMissingTable(err as { code?: string })) return notReady();
    return privateNoStore(serverError(err, "profile.privacy.GET"));
  }
}

export async function PUT(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return privateNoStore(crossSite);
  try {
    const claims = sessionClaims(req);
    const me = viewerIdentity(claims);
    if (!claims || !me) return privateNoStore(signedOut());
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return privateNoStore(zodError(parsed.error));
    const input = parsed.data;
    const supabase = getServiceClient();
    const ids = await personIds(claims);

    // Wallets: every one must be provably the caller's, or nothing is saved.
    let owned: string[] | null = null;
    const walletUpdates: { address: string; visibility: string }[] = [];
    if (input.wallets?.length) {
      owned = await ownedWallets(claims, ids);
      if (owned === null) return refuse("Could not confirm your wallets right now. Try again.", 503);
      for (const w of input.wallets) {
        const address = normalizeAddress(w.address);
        if (!address || !owned.includes(address)) return refuse("That wallet is not linked to you.", 400);
        walletUpdates.push({ address, visibility: w.visibility });
      }
    }

    if (input.nickname !== undefined && input.nickname !== null) {
      // Each new name asks the public Farcaster nodes about its look-alikes.
      if (memoryLimitHit(`nickname:${me}`, NICKNAME_LIMIT, NICKNAME_WINDOW_MS)) {
        return refuse("Too many tries. Wait a few minutes and try again.", 429);
      }
      const refused = await refusedNickname(input.nickname, ids);
      if (refused) return refused;
    }

    if (input.nickname !== undefined || input.visibility !== undefined) {
      const error = await saveProfile(me, ids, input.nickname, input.visibility);
      if (error?.code === "23505") return refuse("That nickname is taken.", 409);
      if (error) throw error;
    }

    if (walletUpdates.length) {
      const saved = (await savedRows(ids)).wallets;
      for (const w of walletUpdates) {
        for (const id of ids) {
          const now = new Date().toISOString();
          const exists = saved.some((r) => r.person_id === id && r.address === w.address);
          const write = exists
            ? await supabase.from("wallet_visibility").update({ visibility: w.visibility, updated_at: now }).eq("person_id", id).eq("address", w.address)
            : await supabase.from("wallet_visibility").insert({ person_id: id, address: w.address, visibility: w.visibility, updated_at: now });
          if (write.error) throw write.error;
        }
      }
    }

    return privateNoStore(ok(await readSettings(ids, owned ?? (await ownedWallets(claims, ids)))));
  } catch (err) {
    if (isMissingTable(err as { code?: string })) return notReady();
    return privateNoStore(serverError(err, "profile.privacy.PUT"));
  }
}
