import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { getServiceClient } from "@/lib/supabase/server";
import { memoryLimitHit } from "@/lib/memory-limit";

// Client IP, hashed so we never store raw addresses. Salted so the hash cannot be
// reversed by guessing IPs. The salt comes ONLY from the RATE_LIMIT_SALT env var:
// a salt committed to a public repo protects nothing, so there is no built-in
// fallback. If it is unset or empty we fail CLOSED (throw) rather than hash with a
// guessable value. Callers run inside try/catch and turn the throw into a 500.
// Never log or echo the value. Changing the salt changes every hash, so existing
// rate-limit rows stop matching once; keep the value stable after it is set.
export function clientIpHash(req: NextRequest): string {
  // Vercel sets these headers at the edge; do not trust caller-controlled XFF.
  const ip =
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  const salt = process.env.RATE_LIMIT_SALT;
  if (!salt) {
    throw new Error("RATE_LIMIT_SALT is not set; refusing to hash client IPs without a salt");
  }
  return createHash("sha256")
    .update(`${salt}:${ip}`)
    .digest("hex")
    .slice(0, 32);
}

// How many self-serve hearths this ip_hash created inside the window. Durable -
// it uses the Postgres we already run, no KV/Redis to provision. IP rotation can
// bypass it, so pair it with a review gate for real abuse defense; this stops the
// casual flood.
export async function selfServeCountInWindow(
  ipHash: string,
  windowMs: number,
): Promise<number> {
  const supabase = getServiceClient();
  const since = new Date(Date.now() - windowMs).toISOString();
  const { count, error } = await supabase
    .from("hearths")
    .select("id", { count: "exact", head: true })
    .filter("metadata->>ip_hash", "eq", ipHash)
    .gte("created_at", since);
  // Fail CLOSED: a failed count must never read as 0, or a DB hiccup lifts the
  // limit entirely and lets an actor flood. Throw so the caller returns a 500
  // instead of granting an un-counted write.
  if (error) throw error;
  return count ?? 0;
}

export const SELF_SERVE_LIMIT = 3;
export const SELF_SERVE_WINDOW_MS = 60 * 60 * 1000; // 1 hour

// How many boosts a single ip_hash may cast inside the window. Boost is a public,
// unauthenticated write whose `backer` is a caller-supplied string, so without a
// cap one actor can inflate a Hearth's public boost/backer counts (rendered as
// social proof) and spam rows. Same DB-backed, no-KV pattern as create-spark;
// the ip_hash is stored on hearth_backers.metadata at insert time. IP rotation
// can bypass it, so pair with a verified-identity requirement for real defense.
// Waitlist joins use a database function so both quotas are shared across instances and the
// site-wide count plus insert happen under one transaction lock.
export const WAITLIST_PER_IP_LIMIT = 5;
export const WAITLIST_PER_IP_WINDOW_MS = 60 * 60 * 1000; // 1 hour
export const WAITLIST_SITE_LIMIT = 60;
export const WAITLIST_SITE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

const MISSING_WAITLIST_LIMITER_CODES = new Set(["42883", "PGRST202"]);

// Temporary until migration 0022 has been applied everywhere. This intentionally mirrors
// the pre-0022 route: its address cap is per process and its site cap uses count then insert.
async function joinWaitlistLegacy(
  supabase: ReturnType<typeof getServiceClient>,
  input: { email: string; ref: string | null; interest: string | null; ipHash: string },
): Promise<boolean> {
  if (memoryLimitHit(`waitlist:${input.ipHash}`, WAITLIST_PER_IP_LIMIT, WAITLIST_PER_IP_WINDOW_MS)) return false;

  const since = new Date(Date.now() - WAITLIST_SITE_WINDOW_MS).toISOString();
  const { count, error: countError } = await supabase
    .from("waitlist")
    .select("id", { count: "exact", head: true })
    .gte("created_at", since);
  if (countError) throw countError;
  if ((count ?? 0) >= WAITLIST_SITE_LIMIT) return false;

  const { error: insertError } = await supabase.from("waitlist").insert({
    email: input.email,
    ref: input.ref,
    interest: input.interest,
  });
  // Preserve the old non-enumerating success response for duplicate email addresses.
  if (insertError && insertError.code !== "23505") throw insertError;
  return true;
}

export async function joinWaitlistWithinLimits(input: {
  email: string;
  ref: string | null;
  interest: string | null;
  ipHash: string;
}): Promise<boolean> {
  const supabase = getServiceClient();
  const { data, error } = await supabase.rpc("join_waitlist_with_limits", {
    p_email: input.email,
    p_ref: input.ref,
    p_interest: input.interest,
    p_ip_hash: input.ipHash,
    p_site_limit: WAITLIST_SITE_LIMIT,
    p_site_window_seconds: WAITLIST_SITE_WINDOW_MS / 1000,
    p_ip_limit: WAITLIST_PER_IP_LIMIT,
    p_ip_window_seconds: WAITLIST_PER_IP_WINDOW_MS / 1000,
  });
  if (error) {
    if (MISSING_WAITLIST_LIMITER_CODES.has(error.code ?? "")) {
      console.warn(`[sparkz:waitlist] atomic limiter unavailable (${error.code}); using temporary legacy limits until migration 0022 is applied`);
      return joinWaitlistLegacy(supabase, input);
    }
    throw error;
  }
  const result = Array.isArray(data) ? data[0] : data;
  if (!result || typeof result !== "object" || typeof (result as { accepted?: unknown }).accepted !== "boolean") {
    throw new Error("waitlist limiter returned an invalid result");
  }
  return (result as { accepted: boolean }).accepted;
}

// Shared durable sliding window (migration 0027, rate_limit_hit). True when the caller is
// over the limit; a refused call is not counted. Fails CLOSED like the other durable
// limiters: a database error throws, and the route turns it into a 500 rather than letting
// an un-counted call through. The one exception mirrors the waitlist: while migration 0027
// is not applied yet (function missing), it falls back to the per-process window and logs a
// warning, so deploying the code before the migration does not take the route down.
export async function durableLimitHit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const supabase = getServiceClient();
  const { data, error } = await supabase.rpc("rate_limit_hit", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: Math.ceil(windowMs / 1000),
  });
  if (error) {
    if (MISSING_WAITLIST_LIMITER_CODES.has(error.code ?? "")) {
      console.warn(`[sparkz:rate-limit] durable limiter unavailable (${error.code}); using per-process limits until migration 0027 is applied`);
      return memoryLimitHit(key, limit, windowMs);
    }
    throw error;
  }
  const result = Array.isArray(data) ? data[0] : data;
  if (!result || typeof result !== "object" || typeof (result as { limited?: unknown }).limited !== "boolean") {
    throw new Error("rate limiter returned an invalid result");
  }
  return (result as { limited: boolean }).limited;
}

export const BOOST_LIMIT = 20;
export const BOOST_WINDOW_MS = 60 * 60 * 1000; // 1 hour

export async function boostCountInWindow(
  ipHash: string,
  windowMs: number,
): Promise<number> {
  const supabase = getServiceClient();
  const since = new Date(Date.now() - windowMs).toISOString();
  const { count, error } = await supabase
    .from("hearth_backers")
    .select("id", { count: "exact", head: true })
    .eq("kind", "boost")
    .filter("metadata->>ip_hash", "eq", ipHash)
    .gte("created_at", since);
  // Fail CLOSED (see selfServeCountInWindow) - a failed count must not read as 0.
  if (error) throw error;
  return count ?? 0;
}
