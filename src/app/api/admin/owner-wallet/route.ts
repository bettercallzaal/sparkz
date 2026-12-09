import type { NextRequest } from "next/server";
import { z } from "zod";
import { getServiceClient } from "@/lib/supabase/server";
import { ok, badRequest, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";

const schema = z
  .object({
    slug: z.string().min(1).max(80).regex(/^[a-z0-9-]+$/),
    wallet: z.string().trim().regex(/^0x[0-9a-fA-F]{40}$/),
  })
  .strict();

// POST /api/admin/owner-wallet - give an ownerless Hearth a wallet owner (owner_wallet), the
// rule from #506, without Farcaster. First use: the songchainn and zao-music Hearths for
// IMan's wallet (9 Dec 2026). Admin only. Sets owner_wallet only when it is empty, so an
// existing owner is never replaced from here; the same wallet again is a no-op. owner_fid
// is never read or written.
export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const denied = requireAdmin(req);
    if (denied) return denied;
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const slug = parsed.data.slug;
    const wallet = parsed.data.wallet.toLowerCase();
    const db = getServiceClient();

    const { data: hearth, error: readError } = await db
      .from("hearths").select("id, slug, owner_wallet").eq("slug", slug).maybeSingle();
    if (readError) throw readError;
    if (!hearth) return badRequest("No Hearth with that slug.");
    const h = hearth as { id: string; slug: string; owner_wallet: string | null };
    const current = (h.owner_wallet ?? "").toLowerCase();
    if (current === wallet) return ok({ slug: h.slug, owner_wallet: wallet, changed: false });
    if (current) return badRequest("That Hearth already has a wallet owner. Change it from its settings.");

    // Compare-and-set: only while still ownerless, so two admins cannot race.
    const { data: done, error } = await db
      .from("hearths").update({ owner_wallet: wallet }).eq("id", h.id).is("owner_wallet", null).select("id");
    if (error) throw error;
    if (!done || done.length === 0) return badRequest("That Hearth got an owner in the meantime. Reload and check.");
    return ok({ slug: h.slug, owner_wallet: wallet, changed: true });
  } catch (err) {
    return serverError(err, "admin.ownerWallet.POST");
  }
}
