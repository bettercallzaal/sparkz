import type { NextRequest } from "next/server";
import { z } from "zod";
import { isAddress } from "viem";
import { getServiceClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { badRequest, forbidCrossSite, ok, serverError, zodError } from "@/lib/http";
import { hatExists, hearthHatConfig, parseHatId, prettyHatId, treeOf, ZAO_TREE } from "@/lib/hats";

// POST /api/capsules/hat - give a Hearth its own hat, or take it away. Operators only: which
// hat a project hands out is a membership decision. Body { hearth_id, hat, claims_hatter? }:
// hat is the id the Hats app shows ("226.1.1.13.1") or null to clear; claims_hatter is the
// claims module for that hat when it is not the shared one.
//
// The hat must already exist and be active in the ZAO tree (226), checked on chain here, so a
// typo never shows people a claim button for a hat nobody made. Nothing is minted or signed:
// members claim from their own wallet on the Hearth page.

const hearthHatSchema = z.object({
  hearth_id: z.string().uuid(),
  hat: z.string().trim().max(80).nullable(),
  claims_hatter: z
    .string()
    .trim()
    .refine((s) => isAddress(s), "Not an address.")
    .nullable()
    .optional(),
});

export async function POST(req: NextRequest) {
  try {
    const crossSite = forbidCrossSite(req);
    if (crossSite) return crossSite;
    const denied = requireAdmin(req);
    if (denied) return denied;

    const parsed = hearthHatSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const { hearth_id, hat, claims_hatter } = parsed.data;

    let pretty: string | null = null;
    if (hat) {
      const id = parseHatId(hat);
      if (!id) return badRequest("Not a hat id. Use the id the Hats app shows, like 226.1.1.13.1.");
      if (treeOf(id) !== ZAO_TREE) return badRequest("That hat is not in the ZAO tree (226).");
      pretty = prettyHatId(id);
      const cfg = hearthHatConfig({ hat: pretty, hat_claims_hatter: claims_hatter ?? undefined });
      if (!cfg) return badRequest("Not a ZAO hat.");
      const onChain = await hatExists(cfg);
      if (!onChain.exists) return badRequest(`Hat ${pretty} does not exist yet. Make it in the Hats app first.`);
      if (!onChain.active) return badRequest(`Hat ${pretty} is switched off in the Hats app.`);
    }

    const supabase = getServiceClient();
    const { data: existing, error: readErr } = await supabase
      .from("hearths")
      .select("metadata")
      .eq("id", hearth_id)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!existing) return badRequest("hearth not found");

    const metadata: Record<string, unknown> = { ...((existing.metadata as Record<string, unknown>) ?? {}) };
    if (pretty) {
      metadata.hat = pretty;
      if (claims_hatter) metadata.hat_claims_hatter = claims_hatter;
      else delete metadata.hat_claims_hatter;
    } else {
      delete metadata.hat;
      delete metadata.hat_claims_hatter;
    }

    const { error } = await supabase
      .from("hearths")
      .update({ metadata, updated_at: new Date().toISOString() })
      .eq("id", hearth_id);
    if (error) throw error;

    return ok({ hearth_id, hat: pretty, claims_hatter: pretty ? claims_hatter ?? null : null });
  } catch (err) {
    return serverError(err, "hearths.hat.POST");
  }
}
