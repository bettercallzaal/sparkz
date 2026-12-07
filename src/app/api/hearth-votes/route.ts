import type { NextRequest } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { sessionClaims, readSessionClaims, SESSION_COOKIE } from "@/lib/session";
import { viewerIdentity } from "@/lib/moderation";
import { adminGateFor } from "@/lib/admin-gate";
import { canViewHearth } from "@/lib/hearth-visibility";
import { ok, badRequest, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { finalizeIfDue, publicRecord } from "@/lib/hearth-vote-store";
import { publicVoterCode, type Proposal } from "@/lib/hearth-proposals";
import { tally } from "@/lib/governance-vote";
import { weightSource, WeightUnavailableError, ZorNotConfiguredError } from "@/lib/governance-weight";

export const dynamic = "force-dynamic";
const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status });

// GET /api/hearth-votes?hearth_id=<uuid> - the public record. Every ballot (a short code,
// the choice and the weight), the tally, the result and any veto with its reason. No
// wallet addresses and no identities, so anyone can check the count.
export async function GET(req: NextRequest) {
  try {
    const hid = z.string().uuid().safeParse(req.nextUrl.searchParams.get("hearth_id"));
    if (!hid.success) return badRequest("hearth_id is required");
    const sb = getServiceClient();
    const { data: hearth, error } = await sb.from("hearths").select("id,metadata,owner_fid,owner_wallet").eq("id", hid.data).maybeSingle();
    if (error) throw error;
    const h = hearth as { id: string; metadata: unknown; owner_fid: number | null; owner_wallet: string | null } | null;
    const claims = readSessionClaims(req.cookies.get(SESSION_COOKIE)?.value);
    if (!h || !canViewHearth(h.metadata, h.owner_fid, claims, adminGateFor(claims) === "admin", h.owner_wallet)) return badRequest("hearth not found");
    return ok({ proposals: await publicRecord(sb, h.id, new Date()) }, 200);
  } catch (err) {
    return serverError(err, "hearth-votes.GET");
  }
}

// POST /api/hearth-votes { proposal_id, choice: "yes" | "no" } - one vote per signed-in
// person. The weight is read onchain (read-only) from the verified wallet on the session.
const voteBody = z.object({ proposal_id: z.string().uuid(), choice: z.enum(["yes", "no"]) }).strict();

export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const claims = sessionClaims(req);
    const me = viewerIdentity(claims);
    if (!me) return fail("Sign in to vote", 401);
    const parsed = voteBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const sb = getServiceClient();
    const now = new Date();
    const { data: row, error } = await sb.from("hearth_proposals").select("*").eq("id", parsed.data.proposal_id).maybeSingle();
    if (error) throw error;
    if (!row) return badRequest("proposal not found");
    const p = await finalizeIfDue(sb, row as Proposal, now);
    if (p.status !== "voting") return fail(p.status === "proposed" ? "Voting has not opened yet." : "Voting on this Hearth has closed.", 409);
    if (!claims?.address) return fail("To vote, sign in with a wallet that holds OG or ZOR.", 403);

    const { data: mine, error: mineErr } = await sb.from("hearth_votes").select("id").eq("proposal_id", p.id).eq("voter_id", me).limit(1);
    if (mineErr) throw mineErr;
    if (mine?.length) return fail("You already voted on this Hearth. One vote per person.", 409);

    const weight = await weightSource().read(claims.address);
    if (weight.og <= 0 && weight.zor <= 0) return fail("Only people who hold OG or ZOR can vote.", 403);

    // The count refuses a weight it cannot hold exactly (above the cap, or not a whole number
    // of millionths) by throwing. Refuse it here, before anything is stored: a stored ballot
    // like that would make every later tally of this proposal throw, and lose the whole count.
    try {
      tally([{ voterId: me, choice: parsed.data.choice, og: weight.og, zor: weight.zor }]);
    } catch (err) {
      if (!(err instanceof RangeError)) throw err;
      return fail("Your OG or ZOR balance is too large to count exactly. Your vote was not recorded.", 422);
    }

    const { error: insErr } = await sb.from("hearth_votes").insert({
      proposal_id: p.id,
      voter_id: me,
      wallet: claims.address.toLowerCase(),
      choice: parsed.data.choice,
      og: weight.og,
      zor: weight.zor,
    });
    if (insErr?.code === "23505") return fail("You already voted on this Hearth. One vote per person.", 409);
    if (insErr) throw insErr;
    // The voter's own receipt code, so they can find their ballot in the public record. Null while no secret is set.
    return ok({ recorded: true, choice: parsed.data.choice, receipt: publicVoterCode(me, p.id) }, 201);
  } catch (err) {
    if (err instanceof ZorNotConfiguredError) return fail("ZOR weight source not configured", 503);
    if (err instanceof WeightUnavailableError) return fail("Could not read OG and ZOR balances right now. Your vote was not recorded. Try again soon.", 503);
    return serverError(err, "hearth-votes.POST");
  }
}
