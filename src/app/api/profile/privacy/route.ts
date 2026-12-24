import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { sessionClaims } from "@/lib/session";
import { viewerIdentity } from "@/lib/moderation";
import { forbidCrossSite, ok, serverError, zodError } from "@/lib/http";
import { ownedWallets } from "@/lib/profile-privacy-server";
import {
  DEFAULT_PROFILE_VISIBILITY,
  DEFAULT_WALLET_VISIBILITY,
  nicknameSchema,
  normalizeAddress,
  visibilitySchema,
} from "@/lib/profile-privacy";

export const dynamic = "force-dynamic";

// /api/profile/privacy - the signed-in person's own privacy settings (ORD-1176, migration
// 0038): nickname, who sees the profile, and who sees each wallet. Only ever the caller's
// own: the person id comes from the verified session, never from the request. A person
// with no saved row reads as the defaults: no nickname, profile Public, every wallet
// Private. Wallet addresses go only to their owner, here, so the settings can name them.

const signedOut = () => NextResponse.json({ ok: false, error: "Sign in to change your privacy" }, { status: 401 });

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

type ProfileRow = { person_id: string; nickname: string | null; visibility: string };
type WalletRow = { address: string; visibility: string };

async function readSettings(me: string, owned: string[] | null) {
  const supabase = getServiceClient();
  const [{ data: profile, error: pErr }, { data: walletRows, error: wErr }] = await Promise.all([
    supabase.from("profiles").select("person_id, nickname, visibility").eq("person_id", me).maybeSingle(),
    supabase.from("wallet_visibility").select("address, visibility").eq("person_id", me),
  ]);
  if (pErr) throw pErr;
  if (wErr) throw wErr;
  const p = profile as ProfileRow | null;
  const levels = new Map(((walletRows ?? []) as WalletRow[]).map((w) => [w.address, w.visibility]));
  return {
    nickname: p?.nickname ?? null,
    visibility: p?.visibility ?? DEFAULT_PROFILE_VISIBILITY,
    // Only wallets the server can prove are the caller's. Null when the Farcaster read
    // failed: the page says so instead of showing an empty list as "no wallets".
    wallets: owned === null ? null : owned.map((address) => ({ address, visibility: levels.get(address) ?? DEFAULT_WALLET_VISIBILITY })),
  };
}

export async function GET(req: NextRequest) {
  try {
    const claims = sessionClaims(req);
    const me = viewerIdentity(claims);
    if (!claims || !me) return signedOut();
    return ok(await readSettings(me, await ownedWallets(claims)));
  } catch (err) {
    return serverError(err, "profile.privacy.GET");
  }
}

export async function PUT(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const claims = sessionClaims(req);
    const me = viewerIdentity(claims);
    if (!claims || !me) return signedOut();
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const input = parsed.data;
    const supabase = getServiceClient();

    // Wallets: every one must be provably the caller's, or nothing is saved.
    let owned: string[] | null = null;
    const walletUpdates: { address: string; visibility: string }[] = [];
    if (input.wallets?.length) {
      owned = await ownedWallets(claims);
      if (owned === null) {
        return NextResponse.json({ ok: false, error: "Could not confirm your wallets right now. Try again." }, { status: 503 });
      }
      for (const w of input.wallets) {
        const address = normalizeAddress(w.address);
        if (!address || !owned.includes(address)) {
          return NextResponse.json({ ok: false, error: "That wallet is not linked to you." }, { status: 400 });
        }
        walletUpdates.push({ address, visibility: w.visibility });
      }
    }

    if (input.nickname !== undefined && input.nickname !== null) {
      // Unique ignoring case (index profiles_nickname_lower_idx). The nickname charset
      // has no LIKE wildcards except "_", which is escaped.
      const { data: taken, error } = await supabase
        .from("profiles")
        .select("person_id")
        .ilike("nickname", input.nickname.replace(/_/g, "\\_"))
        .limit(2);
      if (error) throw error;
      if (((taken ?? []) as { person_id: string }[]).some((r) => r.person_id !== me)) {
        return NextResponse.json({ ok: false, error: "That nickname is taken." }, { status: 409 });
      }
    }

    if (input.nickname !== undefined || input.visibility !== undefined) {
      const { data: existing, error } = await supabase.from("profiles").select("person_id").eq("person_id", me).maybeSingle();
      if (error) throw error;
      const now = new Date().toISOString();
      const changes: Record<string, unknown> = { updated_at: now };
      if (input.nickname !== undefined) changes.nickname = input.nickname;
      if (input.visibility !== undefined) changes.visibility = input.visibility;
      const write = existing
        ? await supabase.from("profiles").update(changes).eq("person_id", me)
        : await supabase.from("profiles").insert({ person_id: me, nickname: null, visibility: DEFAULT_PROFILE_VISIBILITY, ...changes });
      if (write.error?.code === "23505") {
        return NextResponse.json({ ok: false, error: "That nickname is taken." }, { status: 409 });
      }
      if (write.error) throw write.error;
    }

    for (const w of walletUpdates) {
      const { data: existing, error } = await supabase
        .from("wallet_visibility")
        .select("address")
        .eq("person_id", me)
        .eq("address", w.address)
        .maybeSingle();
      if (error) throw error;
      const now = new Date().toISOString();
      const write = existing
        ? await supabase.from("wallet_visibility").update({ visibility: w.visibility, updated_at: now }).eq("person_id", me).eq("address", w.address)
        : await supabase.from("wallet_visibility").insert({ person_id: me, address: w.address, visibility: w.visibility, updated_at: now });
      if (write.error) throw write.error;
    }

    return ok(await readSettings(me, owned ?? (await ownedWallets(claims))));
  } catch (err) {
    return serverError(err, "profile.privacy.PUT");
  }
}
