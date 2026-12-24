import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { ok, serverError, forbidCrossSite, zodError } from "@/lib/http";
import { sessionClaims, clearSessionCookie } from "@/lib/session";
import { viewerIdentity } from "@/lib/moderation";
import { getProfile } from "@/lib/hypersnap";
import { deleteAccountFor } from "@/lib/accounts";
import { linkedBackerIds } from "@/lib/backer-ids";

export const dynamic = "force-dynamic";

// POST /api/account/delete - delete the signed-in person's Sparkz account from inside the
// app (App Store guideline 5.1.1(v): an app with sign-in must offer deletion in the app).
//
// Sparkz has no users table: a person is a verified session (an FID or a wallet), and
// what Sparkz holds about them is the rows keyed by that identity. Deleting the account
// removes those rows and ends the session:
//   - hearth_backers rows are never deleted, boosts included (Zaal, 23 Nov: "all records
//     stay ... Remove their name and any link on Sparkz between them and that wallet and
//     account. The wallet stays."). Every row keyed by the identity is anonymised:
//       - a row keyed by "fid:<n>" gets backer_id "deleted:<row id>" and backer_kind
//         "user". The row id keeps the boost unique index (hearth_id, backer_id, 0007)
//         satisfied when two deleted people boosted the same Hearth;
//       - a row keyed by the wallet keeps the wallet, as on-chain records do;
//       - on every one of those rows, personal metadata keys (ip_hash, email, fid,
//         fc_username...) go, so no row links the account to the wallet. Amount, unit,
//         provider, provider_ref (txhash) and chain are untouched.
//     This covers every id linked to the account, not only the ones in this session;
//   - backer_privacy rows (the private backer setting and its number, migration 0028) for
//     all of those ids, so the shared number no longer ties them together;
//   - team_signups rows whose wallet is the session address. team_signups has no fid
//     column, so for an FID session the rows are matched through the account's own
//     Farcaster record (the Hypersnap node): the handle it signed up with equal to its
//     username, or the wallet equal to its primary address. A node that is down matches
//     nothing there; the rest of the delete still runs;
//   - content_reports they filed, user_blocks they made (migration 0009), and follows in
//     either direction (migration 0016). Blocks other people made of them stay: those are
//     the other person's choice;
//   - sparks.created_by_fid is cleared (the Spark belongs to its Hearth and stays);
//   - owner_fid / owner_wallet is cleared on Hearths they own that are asleep (dormant),
//     and those Hearths lose the email and IP hash saved when they were opened
//     (metadata.owner_email, metadata.ip_hash, from /api/capsules/create-spark).
// A Hearth they own that is still awake blocks the delete (Zaal, D5: give it away or put
// it to sleep first), so no live Hearth is left without an owner. The response names
// those Hearths so the app can say which. Their Farcaster account is never touched.
//
// A Sparkz account (Apple, Google, GitHub or email sign-in, migration 0011) is deleted too:
// the accounts row and every way to sign in to it, the stored email included. Its boosts,
// keyed "acct:<id>", are anonymised like an FID's.
//
// The session is a signed cookie with no server-side store, so ending it means clearing
// the cookie on this response.

const bodySchema = z.object({ confirm: z.literal("delete") });

const IDENTITY_REQUIRED = "Sign in to delete your Sparkz data";
// What an anonymised FID row says instead of the person (backer_id is not null in 0001),
// followed by the row's own id. The public pages show anything that is not an @handle or
// a wallet as "a supporter" (maskBacker in src/lib/sanitize.ts).
const ANONYMOUS_PREFIX = "deleted:";
// Metadata keys on a backing row that can point back to a person (boost and the ledger
// adapter can write them).
const PERSONAL_META_KEYS = [
  "ip_hash",
  "owner_email",
  "email",
  "fid",
  "username",
  "fc_username",
  "wallet",
] as const;

// Keys on a Hearth's metadata saved about the person who opened it (create-spark).
const HEARTH_PERSONAL_KEYS = ["owner_email", "ip_hash"] as const;

type OwnedHearth = { id: string; slug: string; name: string; status: string; metadata?: Record<string, unknown> | null };

// Escape LIKE wildcards so a username matches only itself (case-insensitively).
function likeExact(v: string): string {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function POST(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;

    const claims = sessionClaims(req);
    if (!claims || (!claims.fid && !claims.address && !claims.accountId)) {
      return NextResponse.json({ ok: false, error: IDENTITY_REQUIRED }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) return zodError(parsed.error);

    const supabase = getServiceClient();
    const fid = claims.fid;
    const address = claims.address;

    // Hearths this identity owns, by FID and by wallet.
    const owned: OwnedHearth[] = [];
    if (fid) {
      const { data, error } = await supabase
        .from("hearths")
        .select("id, slug, name, status, metadata")
        .eq("owner_fid", fid);
      if (error) throw error;
      owned.push(...((data as OwnedHearth[]) ?? []));
    }
    if (address) {
      const { data, error } = await supabase
        .from("hearths")
        .select("id, slug, name, status, metadata")
        .eq("owner_wallet", address);
      if (error) throw error;
      for (const h of (data as OwnedHearth[]) ?? []) {
        if (!owned.some((o) => o.id === h.id)) owned.push(h);
      }
    }

    const awake = owned.filter((h) => h.status !== "dormant");
    if (awake.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "Give each Hearth you own to someone, or put it to sleep, before deleting your Sparkz data.",
          hearths: awake.map((h) => ({ slug: h.slug, name: h.name })),
        },
        { status: 409 },
      );
    }

    // Nothing is deleted from hearth_backers; every row tied to the person is anonymised.
    // Linked ids are read now, while the account that links them still exists.
    const sessionIds = [
      fid ? `fid:${fid}` : null,
      address,
      claims.accountId ? `acct:${claims.accountId}` : null,
    ].filter((v): v is string => v !== null);
    const backerIds = [...new Set([...(await linkedBackerIds(sessionIds)).values()].flat())];
    for (const backerId of backerIds) {
      const keepsWallet = /^0x/i.test(backerId);
      // Row by row, so each row's metadata loses the keys that can point back to a person
      // and keeps the rest.
      const { data: rows, error: rowsErr } = await supabase
        .from("hearth_backers")
        .select("id, metadata")
        .eq("backer_id", backerId);
      if (rowsErr) throw rowsErr;
      for (const row of (rows as { id: string; metadata: Record<string, unknown> | null }[]) ?? []) {
        const metadata = { ...(row.metadata ?? {}) };
        for (const k of PERSONAL_META_KEYS) delete metadata[k];
        const patch = keepsWallet
          ? { metadata }
          : { backer_id: `${ANONYMOUS_PREFIX}${row.id}`, backer_kind: "user", metadata };
        const { error: anonErr } = await supabase.from("hearth_backers").update(patch).eq("id", row.id);
        if (anonErr) throw anonErr;
      }
    }
    if (address) {
      const { error: teamErr } = await supabase.from("team_signups").delete().eq("wallet", address);
      if (teamErr) throw teamErr;
    }
    if (fid) {
      const profile = await getProfile(fid);
      const username = profile?.username?.replace(/^@/, "").trim();
      if (username) {
        const { error } = await supabase.from("team_signups").delete().ilike("handle", likeExact(username));
        if (error) throw error;
      }
      const primary = profile?.address?.trim().toLowerCase();
      if (primary && /^0x[0-9a-f]{40}$/.test(primary)) {
        const { error } = await supabase.from("team_signups").delete().eq("wallet", primary);
        if (error) throw error;
      }
    }

    // Reports they filed and blocks they made.
    const identity = viewerIdentity(claims);
    if (identity) {
      const { error: repErr } = await supabase.from("content_reports").delete().eq("reporter_id", identity);
      if (repErr) throw repErr;
      const { error: blockErr } = await supabase.from("user_blocks").delete().eq("blocker_id", identity);
      if (blockErr) throw blockErr;
    }

    // Linked sessions can carry several identities. Follows are keyed by whichever one
    // was active when the row was written, so remove each supported form in both directions.
    const followIdentities = new Set<string>();
    if (fid) followIdentities.add(`fid:${fid}`);
    if (address) followIdentities.add(address.toLowerCase());
    if (claims.accountId) followIdentities.add(`acct:${claims.accountId}`);
    for (const followIdentity of followIdentities) {
      const { error: followingErr } = await supabase.from("follows").delete().eq("follower_id", followIdentity);
      if (followingErr) throw followingErr;
      const { error: followersErr } = await supabase.from("follows").delete().eq("followee_id", followIdentity);
      if (followersErr) throw followersErr;
    }

    // Sparks they lit stay on their Hearth; only the link to the person goes.
    if (fid) {
      const { error } = await supabase.from("sparks").update({ created_by_fid: null }).eq("created_by_fid", fid);
      if (error) throw error;
    }

    // Asleep Hearths they owned lose the owner link and what was saved about the person
    // who opened them; the rest of the metadata (review state, Farcaster link) stays.
    for (const h of owned) {
      const metadata = { ...(h.metadata ?? {}) };
      for (const k of HEARTH_PERSONAL_KEYS) delete metadata[k];
      const { error } = await supabase
        .from("hearths")
        .update({ owner_fid: null, owner_wallet: null, metadata })
        .eq("id", h.id);
      if (error) throw error;
    }

    // The private backer setting of every linked id. Before the account goes, so a failed
    // delete can be retried while the ids are still linked.
    const { error: privacyErr } = await supabase.from("backer_privacy").delete().in("backer_id", backerIds);
    if (privacyErr) throw privacyErr;

    // The account and its sign-in identities, last, once nothing above failed.
    await deleteAccountFor(claims);

    const res = ok({ deleted: true });
    clearSessionCookie(res);
    return res;
  } catch (err) {
    return serverError(err, "account.delete.POST");
  }
}
