import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { sessionClaims } from "@/lib/session";
import { viewerIdentity } from "@/lib/moderation";
import { badRequest, ok, serverError, zodError, forbidCrossSite } from "@/lib/http";
import { z } from "zod";

export const dynamic = "force-dynamic";
const bodySchema = z.object({ fid: z.number().int().positive().safe() }).strict();
const signedOut = () => Response.json({ ok: false, error: "Sign in to follow people" }, { status: 401 });
const personId = (fid: number) => `fid:${fid}`;

// GET returns only public FIDs. It never returns wallet identities or stored rows verbatim.
export async function GET(req: NextRequest) {
  try {
    const me = viewerIdentity(sessionClaims(req));
    if (!me) return signedOut();
    const supabase = getServiceClient();
    const targetFid = req.nextUrl.searchParams.get("fid");
    if (targetFid !== null) {
      const parsedFid = z.string().regex(/^[1-9]\d{0,9}$/).safeParse(targetFid);
      if (!parsedFid.success) return badRequest("Invalid Farcaster profile.");
      const target = personId(Number(targetFid));
      const [{ data: outgoing, error: outgoingError }, { data: incoming, error: incomingError }] = await Promise.all([
        supabase.from("follows").select("follower_id").eq("follower_id", me).eq("followee_id", target).maybeSingle(),
        supabase.from("follows").select("follower_id").eq("follower_id", target).eq("followee_id", me).maybeSingle(),
      ]);
      if (outgoingError) throw outgoingError;
      if (incomingError) throw incomingError;
      return ok({ following: Boolean(outgoing), mutual: Boolean(outgoing && incoming) });
    }
    const [{ data: following, error: followingError }, { data: followers, error: followersError }] = await Promise.all([
      supabase.from("follows").select("followee_id").eq("follower_id", me).limit(500),
      supabase.from("follows").select("follower_id").eq("followee_id", me).limit(500),
    ]);
    if (followingError) throw followingError;
    if (followersError) throw followersError;
    const outgoing = ((following ?? []) as { followee_id: string }[]).map((row) => row.followee_id);
    const incoming = ((followers ?? []) as { follower_id: string }[]).map((row) => row.follower_id);
    const outgoingSet = new Set(outgoing);
    const incomingSet = new Set(incoming);
    const publicFids = (ids: string[]) => ids.flatMap((id) => {
      const match = /^fid:([1-9]\d*)$/.exec(id);
      return match ? [Number(match[1])] : [];
    });
    return ok({
      following: publicFids(outgoing),
      followers: publicFids(incoming),
      notFollowingBack: publicFids(outgoing.filter((id) => !incomingSet.has(id))),
      followBack: publicFids(incoming.filter((id) => !outgoingSet.has(id))),
      friends: publicFids(outgoing.filter((id) => incomingSet.has(id))),
    });
  } catch (err) { return serverError(err, "follows.GET"); }
}

export async function POST(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const me = viewerIdentity(sessionClaims(req));
    if (!me) return signedOut();
    if (!me.startsWith("fid:")) return badRequest("A Farcaster profile is required to follow people.");
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const target = personId(parsed.data.fid);
    if (target === me) return badRequest("You cannot follow yourself.");
    const supabase = getServiceClient();
    const [blockedByMe, blockedByTarget] = await Promise.all([
      supabase.from("user_blocks").select("id").eq("blocker_id", me).eq("blocked_id", target).limit(1),
      supabase.from("user_blocks").select("id").eq("blocker_id", target).eq("blocked_id", me).limit(1),
    ]);
    if (blockedByMe.error) throw blockedByMe.error;
    if (blockedByTarget.error) throw blockedByTarget.error;
    if (blockedByMe.data?.length || blockedByTarget.data?.length) return badRequest("This follow is unavailable.");
    const { data: existing, error: existingError } = await supabase.from("follows").select("follower_id")
      .eq("follower_id", me).eq("followee_id", target).maybeSingle();
    if (existingError) throw existingError;
    if (existing) {
      const { data: reverse, error: reverseError } = await supabase.from("follows").select("follower_id")
        .eq("follower_id", target).eq("followee_id", me).maybeSingle();
      if (reverseError) throw reverseError;
      return ok({ following: true, mutual: Boolean(reverse) });
    }
    const { error } = await supabase.from("follows").insert({ follower_id: me, followee_id: target });
    if (error?.code === "23505") {
      const { data: reverse, error: reverseError } = await supabase.from("follows").select("follower_id")
        .eq("follower_id", target).eq("followee_id", me).maybeSingle();
      if (reverseError) throw reverseError;
      return ok({ following: true, mutual: Boolean(reverse) });
    }
    if (error) throw error;
    const { data: reverse, error: reverseError } = await supabase.from("follows").select("follower_id")
      .eq("follower_id", target).eq("followee_id", me).maybeSingle();
    if (reverseError) throw reverseError;
    return ok({ following: true, mutual: Boolean(reverse) }, 201);
  } catch (err) { return serverError(err, "follows.POST"); }
}

export async function DELETE(req: NextRequest) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const me = viewerIdentity(sessionClaims(req));
    if (!me) return signedOut();
    if (!me.startsWith("fid:")) return badRequest("A Farcaster profile is required to follow people.");
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);
    const target = personId(parsed.data.fid);
    if (target === me) return badRequest("You cannot follow yourself.");
    const { error } = await getServiceClient().from("follows").delete().eq("follower_id", me).eq("followee_id", target);
    if (error) throw error;
    return ok({ following: false });
  } catch (err) { return serverError(err, "follows.DELETE"); }
}
