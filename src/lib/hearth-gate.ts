import { cookies } from "next/headers";
import { getServiceClient } from "@/lib/supabase/server";
import type { Hearth, HearthBacker } from "@/lib/supabase/types";
import { readSessionClaims, SESSION_COOKIE, type SessionClaims } from "@/lib/session";
import { isAdminAddress, isAdminFid } from "@/lib/admin-identities";
import { canViewHearth } from "@/lib/hearth-visibility";
import { blockedOwnerOf } from "@/lib/moderation";
import { viewerBlockedOwners } from "@/lib/blocks-viewer";

export interface HearthView {
  hearth: Hearth;
  backers: HearthBacker[];
  boostCount: number;
}

export type Gate = { kind: "ok" } | { kind: "hidden" } | { kind: "blocked"; owner: string };

/** The one visibility rule for a Hearth page and its share metadata. Pure. */
export function gateHearth(hearth: Hearth, viewer: SessionClaims | null, admin: boolean, blocked: ReadonlySet<string>): Gate {
  if (!canViewHearth(hearth.metadata, hearth.owner_fid, viewer, admin, hearth.owner_wallet)) return { kind: "hidden" };
  const owner = blockedOwnerOf(hearth, blocked);
  return owner ? { kind: "blocked", owner } : { kind: "ok" };
}

export async function load(slug: string): Promise<HearthView | null> {
  const supabase = getServiceClient();
  const { data: hearth } = await supabase.from("hearths").select("*").eq("slug", slug).maybeSingle();
  if (!hearth) return null;

  const c = hearth as Hearth;
  const { data: backers } = await supabase
    .from("hearth_backers")
    .select("*")
    .eq("hearth_id", c.id)
    .order("created_at", { ascending: false });

  const backersList = (backers as HearthBacker[]) ?? [];
  return {
    hearth: c,
    backers: backersList,
    boostCount: backersList.filter((b) => b.kind === "boost").length,
  };
}

/** load(slug) plus the viewer and the gate; used by both the page and generateMetadata. */
export async function loadGated(slug: string): Promise<{ view: HearthView; viewer: SessionClaims | null; admin: boolean; blocked: ReadonlySet<string>; gate: Gate } | null> {
  const view = await load(slug);
  if (!view) return null;
  const jar = await cookies();
  const viewer = readSessionClaims(jar.get(SESSION_COOKIE)?.value);
  const admin = isAdminFid(viewer?.fid) || isAdminAddress(viewer?.address);
  const blocked = await viewerBlockedOwners();
  return { view, viewer, admin, blocked, gate: gateHearth(view.hearth, viewer, admin, blocked) };
}
