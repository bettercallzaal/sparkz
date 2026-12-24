import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { privateNoStore } from "@/lib/blocked-by-owner";
import { boosterIds } from "@/lib/boost-state";
import { forbidCrossSite, ok, serverError, zodError } from "@/lib/http";
import { sessionClaims } from "@/lib/session";
import { getServiceClient } from "@/lib/supabase/server";
import type { PrivacyRow } from "@/lib/backer-privacy-rows";

// ORD-1710: the signed-in person's "private backer" setting. Off by default (names show).
// On, every id they boost with (fid, wallet, account) shows as one "user #N".

const bodySchema = z.object({ private: z.boolean() }).strict();

function signedOut() {
  return NextResponse.json({ ok: false, error: "Sign in to manage how you show as a backer" }, { status: 401 });
}

async function rowsFor(ids: string[]): Promise<PrivacyRow[]> {
  const { data, error } = await getServiceClient()
    .from("backer_privacy")
    .select("backer_id, private, public_number")
    .in("backer_id", ids);
  if (error) throw error;
  return (data as PrivacyRow[] | null) ?? [];
}

export async function GET(req: NextRequest) {
  try {
    const ids = boosterIds(sessionClaims(req));
    if (ids.length === 0) return privateNoStore(signedOut());
    const rows = await rowsFor(ids);
    return privateNoStore(ok({ private: rows.some((r) => r.private) }));
  } catch (err) {
    return privateNoStore(serverError(err, "me.backer-privacy.GET"));
  }
}

export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const ids = boosterIds(sessionClaims(req));
    if (ids.length === 0) return privateNoStore(signedOut());
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return privateNoStore(zodError(parsed.error));
    const isPrivate = parsed.data.private;
    const db = getServiceClient();
    const now = new Date().toISOString();

    const existing = new Map((await rowsFor(ids)).map((r) => [r.backer_id, r]));
    // One number per person: reuse any number one of their ids already has. Otherwise the
    // first id's new row takes the next number from the database sequence.
    let number: number | null = [...existing.values()].find((r) => r.public_number)?.public_number ?? null;
    for (const id of ids) {
      if (existing.has(id)) {
        const { error } = await db.from("backer_privacy").update({ private: isPrivate, updated_at: now }).eq("backer_id", id);
        if (error) throw error;
        continue;
      }
      const row: Record<string, unknown> = { backer_id: id, private: isPrivate, updated_at: now };
      if (number !== null) row.public_number = number;
      const { data, error } = await db.from("backer_privacy").insert(row).select("public_number").single();
      if (error) throw error;
      if (number === null) number = (data as { public_number?: number | null } | null)?.public_number ?? null;
    }
    return privateNoStore(ok({ private: isPrivate }));
  } catch (err) {
    return privateNoStore(serverError(err, "me.backer-privacy.POST"));
  }
}
