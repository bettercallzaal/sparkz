import type { NextRequest } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { sessionClaims, type SessionClaims } from "@/lib/session";
import { viewerIdentity } from "@/lib/moderation";
import { adminGateFor } from "@/lib/admin-gate";
import { canViewHearth } from "@/lib/hearth-visibility";
import { ok, badRequest, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { canPropose, canVeto, closesAt } from "@/lib/hearth-proposals";
import { DEFAULT_TURNOUT_FLOOR_OG, finalizeIfDue } from "@/lib/hearth-vote-store";
import type { Proposal } from "@/lib/hearth-proposals";
import { weightSource, WeightUnavailableError, ZorNotConfiguredError } from "@/lib/governance-weight";

export const dynamic = "force-dynamic";

// POST /api/hearth-proposals  { action: "propose" | "open" | "veto", ... }
//   propose  { hearth_id }                 an admin, or a signed-in holder of OG or ZOR
//   open     { proposal_id }               admin only: starts the 7 days
//   veto     { proposal_id, reason }       admin only: Zaal's pilot veto, public, with a reason
// The identity always comes from the verified session cookie, never from the body.
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("propose"), hearth_id: z.string().uuid() }).strict(),
  z.object({ action: z.literal("open"), proposal_id: z.string().uuid() }).strict(),
  z.object({ action: z.literal("veto"), proposal_id: z.string().uuid(), reason: z.string().trim().min(5).max(500) }).strict(),
]);

const isAdminClaims = (c: SessionClaims | null) => adminGateFor(c) === "admin";
const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status });

export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const claims = sessionClaims(req);
    const me = viewerIdentity(claims);
    if (!me) return fail("Sign in to propose a Hearth", 401);
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const input = parsed.data;
    const admin = isAdminClaims(claims);
    const sb = getServiceClient();
    const now = new Date();

    if (input.action === "propose") {
      const { data: hearth, error } = await sb.from("hearths").select("id,metadata,owner_fid,owner_wallet").eq("id", input.hearth_id).maybeSingle();
      if (error) throw error;
      const h = hearth as { id: string; metadata: unknown; owner_fid: number | null; owner_wallet: string | null } | null;
      if (!h || !canViewHearth(h.metadata, h.owner_fid, claims, admin, h.owner_wallet)) return badRequest("hearth not found");
      let og = 0;
      let zor = 0;
      if (!admin) {
        if (!claims?.address) return fail("To propose, sign in with a wallet that holds OG or ZOR.", 403);
        ({ og, zor } = await weightSource().read(claims.address));
      }
      if (!canPropose({ admin, og, zor })) return fail("Only people who hold OG or ZOR can propose a Hearth.", 403);
      const { data: live, error: liveErr } = await sb.from("hearth_proposals").select("id").eq("hearth_id", h.id).in("status", ["proposed", "voting"]).limit(1);
      if (liveErr) throw liveErr;
      if (live?.length) return fail("This Hearth already has a proposal in progress.", 409);
      const { data, error: insErr } = await sb
        .from("hearth_proposals")
        .insert({ hearth_id: h.id, proposed_by: me, status: "proposed", turnout_floor: DEFAULT_TURNOUT_FLOOR_OG })
        .select()
        .single();
      if (insErr?.code === "23505") return fail("This Hearth already has a proposal in progress.", 409);
      if (insErr) throw insErr;
      return ok({ proposal_id: (data as Proposal).id, status: "proposed" }, 201);
    }

    // open and veto: admin only.
    if (!admin) return fail("Forbidden", 403);
    const { data: row, error: rowErr } = await sb.from("hearth_proposals").select("*").eq("id", input.proposal_id).maybeSingle();
    if (rowErr) throw rowErr;
    if (!row) return badRequest("proposal not found");
    const p = await finalizeIfDue(sb, row as Proposal, now);

    if (input.action === "open") {
      if (p.status !== "proposed") return fail("Voting can only be opened on a proposed Hearth.", 409);
      const { data, error } = await sb
        .from("hearth_proposals")
        .update({ status: "voting", opens_at: now.toISOString(), closes_at: closesAt(now).toISOString() })
        .eq("id", p.id)
        .eq("status", "proposed")
        .select();
      if (error) throw error;
      if (!(data as unknown[] | null)?.length) return fail("Voting can only be opened on a proposed Hearth.", 409);
      return ok({ proposal_id: p.id, status: "voting", closes_at: closesAt(now).toISOString() });
    }

    // veto: Zaal's alone, not every admin.
    if (!canVeto(claims?.fid)) return fail("Only Zaal can use the pilot veto.", 403);
    if (p.status !== "proposed" && p.status !== "voting" && p.status !== "passed") return fail("This proposal is already decided.", 409);
    const { data, error } = await sb
      .from("hearth_proposals")
      .update({ status: "vetoed", veto_reason: input.reason, vetoed_by: me, decided_at: now.toISOString() })
      .eq("id", p.id)
      .eq("status", p.status)
      .select();
    if (error) throw error;
    if (!(data as unknown[] | null)?.length) return fail("This proposal changed. Reload and try again.", 409);
    return ok({ proposal_id: p.id, status: "vetoed" });
  } catch (err) {
    if (err instanceof ZorNotConfiguredError) return fail("ZOR weight source not configured", 503);
    if (err instanceof WeightUnavailableError) return fail("Could not read OG and ZOR balances right now. Try again soon.", 503);
    return serverError(err, "hearth-proposals.POST");
  }
}
