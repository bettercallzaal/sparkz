import { createHmac } from "node:crypto";
import { getServiceClient } from "@/lib/supabase/server";
import { NONCE_MAX_AGE } from "@/lib/session";

// Single-use web sign-in nonces (SIWE and SIWF), shared across every server instance
// (ORD-2064 item 6). The nonce is stored when /api/auth/nonce issues it and consumed by
// one atomic DELETE ... WHERE expires_at > now RETURNING when a verified sign-in arrives:
// of any number of requests carrying the same nonce, on any instance, exactly one removes
// the row and goes on. The signed cookie only says which nonce this browser was given;
// the row is what makes it usable.
//
// Same storage and failure rule as the native Apple nonce (lib/apple-native.ts): the
// existing email_sign_in_codes table (RLS on, no anon policies), keyed by an HMAC with its
// own label ("web-nonce"), so it can never equal an email key or an Apple nonce key. The
// store failing THROWS, like the durable rate limits (lib/rate-limit.ts): callers sit in
// try/catch and answer 500, so a database hiccup never lets a nonce be reused.
const MIN_SECRET_LENGTH = 32;
const NONCE_TABLE = "email_sign_in_codes";

function nonceKey(nonce: string): string | null {
  const s = process.env.SPARKZ_SESSION_SECRET;
  if (!s || s.length < MIN_SECRET_LENGTH) return null;
  return createHmac("sha256", s).update(`web-nonce:${nonce}`).digest("hex");
}

// Store a freshly issued nonce for NONCE_MAX_AGE. Expired rows are cleared first so the
// table does not grow. False when the session secret is missing; throws if the store fails.
export async function storeWebNonce(nonce: string): Promise<boolean> {
  const k = nonceKey(nonce);
  if (!k) return false;
  const supabase = getServiceClient();
  const now = new Date();
  const { error: sweepErr } = await supabase.from(NONCE_TABLE).delete().lt("expires_at", now.toISOString());
  if (sweepErr) throw sweepErr;
  const { error } = await supabase.from(NONCE_TABLE).insert({
    email_hash: k,
    code_hash: k,
    attempts: 0,
    expires_at: new Date(now.getTime() + NONCE_MAX_AGE * 1000).toISOString(),
  });
  if (error) throw error;
  return true;
}

// Use a nonce up. True for exactly one caller per stored, unexpired nonce; false for an
// unknown, already used or expired one. Throws if the store fails (fail closed).
export async function consumeWebNonce(nonce: string): Promise<boolean> {
  const k = nonceKey(nonce);
  if (!k) return false;
  const { data, error } = await getServiceClient()
    .from(NONCE_TABLE)
    .delete()
    .eq("email_hash", k)
    .eq("code_hash", k)
    .gt("expires_at", new Date().toISOString())
    .select("email_hash");
  if (error) throw error;
  return Array.isArray(data) && data.length === 1;
}
