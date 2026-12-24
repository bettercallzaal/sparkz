import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { ok, serverError, forbidCrossSite, zodError } from "@/lib/http";
import { sessionClaims, clearSessionCookie } from "@/lib/session";
import { getProfile } from "@/lib/hypersnap";
import { deletePerson, resolveIdentities } from "@/lib/accounts";
import { isMissingTable } from "@/lib/profile-privacy-server";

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
//         provider, provider_ref (txhash) and chain are untouched;
//   - team_signups rows whose wallet is one of the person's wallets. team_signups has no
//     fid column, so for an FID the rows are matched through the account's own Farcaster
//     record (the Hypersnap node): the wallet equal to its primary address. The handle
//     is free text anyone can type, so it is never matched. A node that is down matches
//     nothing there; the rest of the delete still runs;
//   - their nickname and visibility choices (profiles, wallet_visibility, migration 0038);
//   - backer_privacy rows (the private backer setting and its number, migration 0028) for
//     every one of those identities, so the shared number no longer ties them together;
//   - content_reports they filed, user_blocks they made (migration 0009), and follows in
//     either direction (migration 0016). Blocks other people made of them stay: those are
//     the other person's choice;
//   - event_tickets they hold (migration 0036), door name included. hearth_events they set
//     up stay on the Hearth with created_by "deleted";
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
// Every identity the person has is covered, not only the session's: the FIDs and wallets
// linked to their account count as theirs (resolveIdentities in lib/accounts.ts).
//
// There is no database transaction around the whole (the Farcaster lookup is a network call,
// and the writes span tables); only the last step, deletePerson, is one. Instead the steps are idempotent and ordered: rows are matched by
// identity keys, a handled row stops matching, and the account (the thing the linked keys
// are found through) goes last, so a retry after a failure finishes the delete. The
// session cookie is only cleared on success, so the person can press delete again.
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

// Backing rows are read in pages keyed on id, so the PostgREST row cap (Supabase's max-rows,
// 1000 by default) cannot cut the list short. A page shorter than this is not taken as the
// end, since the server cap may be lower: the loop stops only on an empty page.
const BACKER_PAGE = 500;

type OwnedHearth = { id: string; slug: string; name: string; status: string; metadata?: Record<string, unknown> | null };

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
    // Every key this person is known by: the session's own, and the FIDs and wallets
    // linked to its account. Read before any write; the account is deleted last, so a
    // retry after a failure resolves the same set.
    const ids = await resolveIdentities(claims);
    const { fids, addresses } = ids;
    // The identity strings other tables key on: "fid:<n>", the lower-cased wallet, "acct:<id>".
    const identityKeys = [
      ...fids.map((f) => `fid:${f}`),
      ...addresses,
      ...ids.accountIds.map((a) => `acct:${a}`),
    ];

    // Hearths this identity owns, by FID and by wallet.
    const owned: OwnedHearth[] = [];
    const addOwned = (rows: unknown) => {
      for (const h of (rows as OwnedHearth[]) ?? []) {
        if (!owned.some((o) => o.id === h.id)) owned.push(h);
      }
    };
    if (fids.length > 0) {
      const { data, error } = await supabase
        .from("hearths")
        .select("id, slug, name, status, metadata")
        .in("owner_fid", fids);
      if (error) throw error;
      addOwned(data);
    }
    if (addresses.length > 0) {
      const { data, error } = await supabase
        .from("hearths")
        .select("id, slug, name, status, metadata")
        .in("owner_wallet", addresses);
      if (error) throw error;
      addOwned(data);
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

    // Every step below is safe to run again: it matches rows by the keys above, and a row
    // already handled no longer matches (or is rewritten to the same values). Nothing that
    // the keys are found through (the account and its sign-in identities) goes until the
    // end, so a retry after a failure finishes the job.

    // Nothing is deleted from hearth_backers; every row tied to the person is anonymised.
    const backerIds = identityKeys;
    {
      // Row by row, so each row's metadata loses the keys that can point back to a person
      // and keeps the rest.
      // Every matching row is read before any is rewritten, so the pages see one state.
      type BackerRow = { id: string; backer_id: string; metadata: Record<string, unknown> | null };
      const rows: BackerRow[] = [];
      for (let after: string | null = null; ; ) {
        let q = supabase.from("hearth_backers").select("id, backer_id, metadata").in("backer_id", backerIds);
        if (after !== null) q = q.gt("id", after);
        const { data, error: rowsErr } = await q.order("id", { ascending: true }).limit(BACKER_PAGE);
        if (rowsErr) throw rowsErr;
        const page = (data as BackerRow[] | null) ?? [];
        if (page.length === 0) break;
        rows.push(...page);
        after = String(page[page.length - 1].id);
      }
      for (const row of rows) {
        const keepsWallet = addresses.includes(row.backer_id);
        const metadata = { ...(row.metadata ?? {}) };
        for (const k of PERSONAL_META_KEYS) delete metadata[k];
        const patch = keepsWallet
          ? { metadata }
          : { backer_id: `${ANONYMOUS_PREFIX}${row.id}`, backer_kind: "user", metadata };
        const { error: anonErr } = await supabase.from("hearth_backers").update(patch).eq("id", row.id);
        if (anonErr) throw anonErr;
      }
    }

    // Team sign-ups are matched on the wallet, the one stable id the table has: every
    // wallet linked to the account, and the primary address on each FID's Farcaster
    // record (the Hypersnap node; a node that is down adds nothing). The free-text handle
    // is not an identity, so it is never matched.
    const teamWallets = new Set(addresses);
    for (const fid of fids) {
      const profile = await getProfile(fid);
      const primary = profile?.address?.trim().toLowerCase();
      if (primary && /^0x[0-9a-f]{40}$/.test(primary)) teamWallets.add(primary);
    }
    if (teamWallets.size > 0) {
      const { error } = await supabase.from("team_signups").delete().in("wallet", [...teamWallets]);
      if (error) throw error;
    }

    // Reports they filed and blocks they made, under every key.
    if (identityKeys.length > 0) {
      const { error: repErr } = await supabase.from("content_reports").delete().in("reporter_id", identityKeys);
      if (repErr) throw repErr;
      const { error: blockErr } = await supabase.from("user_blocks").delete().in("blocker_id", identityKeys);
      if (blockErr) throw blockErr;

      // Follows are keyed by whichever identity was active when the row was written, so
      // remove every key in both directions.
      const { error: followingErr } = await supabase.from("follows").delete().in("follower_id", identityKeys);
      if (followingErr) throw followingErr;
      const { error: followersErr } = await supabase.from("follows").delete().in("followee_id", identityKeys);
      if (followersErr) throw followersErr;

      // Their nickname and who-can-see choices, which also frees the nickname.
      const { error: profileErr } = await supabase.from("profiles").delete().in("person_id", identityKeys);
      if (profileErr && !isMissingTable(profileErr)) throw profileErr;
      const { error: walletErr } = await supabase.from("wallet_visibility").delete().in("person_id", identityKeys);
      if (walletErr && !isMissingTable(walletErr)) throw walletErr;

      // Event tickets hold the name they typed for the door, so the whole ticket goes.
      // Events they set up stay with the Hearth and lose the link to them.
      const { error: ticketErr } = await supabase.from("event_tickets").delete().in("holder_id", identityKeys);
      if (ticketErr && !isMissingTable(ticketErr)) throw ticketErr;
      const { error: eventErr } = await supabase.from("hearth_events").update({ created_by: "deleted" }).in("created_by", identityKeys);
      if (eventErr && !isMissingTable(eventErr)) throw eventErr;
    }

    // Sparks they lit stay on their Hearth; only the link to the person goes.
    if (fids.length > 0) {
      const { error } = await supabase.from("sparks").update({ created_by_fid: null }).in("created_by_fid", fids);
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

    // The private backer setting of every identity, the accounts and their sign-in
    // identities, together and last, once nothing above failed.
    await deletePerson(identityKeys, ids.accountIds);

    const res = ok({ deleted: true });
    clearSessionCookie(res);
    return res;
  } catch (err) {
    return serverError(err, "account.delete.POST");
  }
}
