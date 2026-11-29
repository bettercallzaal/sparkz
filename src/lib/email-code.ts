import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { getServiceClient } from "@/lib/supabase/server";

// Email sign-in by one-time code (ORD-1045 item 1). A code, not a magic link: in the
// iPhone app a link would open Safari and sign Safari in, not the app. The person types
// the six digits where they asked for them.
//
// Storage (email_sign_in_codes, migration 0011): keyed by an HMAC of the email, holding
// an HMAC of the code, never either in plain text. 10 minutes, 5 tries, then gone. Both
// HMACs use SPARKZ_SESSION_SECRET, so nothing works without it (fails closed).
//
// Sending: Resend's HTTP API (resend.com) with a plain fetch, so no extra dependency.
// Off until RESEND_API_KEY and SPARKZ_EMAIL_FROM are set (lib/sign-in-providers.ts).

export const CODE_TTL_SECONDS = 10 * 60;
export const MAX_CODE_ATTEMPTS = 5;
const MIN_SECRET_LENGTH = 32;

function key(): string | null {
  const s = process.env.SPARKZ_SESSION_SECRET;
  return s && s.length >= MIN_SECRET_LENGTH ? s : null;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hmac(label: string, value: string): string | null {
  const k = key();
  if (!k) return null;
  return createHmac("sha256", k).update(`${label}:${value}`).digest("hex");
}

export function emailHash(email: string): string | null {
  return hmac("email", normalizeEmail(email));
}

export function codeHash(email: string, code: string): string | null {
  return hmac("code", `${normalizeEmail(email)}:${code}`);
}

export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

// Store a fresh code for this email, replacing any earlier one. Returns false when the
// session secret is missing.
export async function storeCode(email: string, code: string): Promise<boolean> {
  const eh = emailHash(email);
  const ch = codeHash(email, code);
  if (!eh || !ch) return false;
  const supabase = getServiceClient();
  const { error: delErr } = await supabase.from("email_sign_in_codes").delete().eq("email_hash", eh);
  if (delErr) throw delErr;
  const { error } = await supabase.from("email_sign_in_codes").insert({
    email_hash: eh,
    code_hash: ch,
    attempts: 0,
    expires_at: new Date(Date.now() + CODE_TTL_SECONDS * 1000).toISOString(),
  });
  if (error) throw error;
  return true;
}

export type CodeCheck = "ok" | "wrong" | "expired";

// Check a typed code. A right code is used up; a wrong one counts a try, and the fifth
// wrong try (or an expired code) removes the row, so a new code has to be asked for.
export async function checkCode(email: string, code: string): Promise<CodeCheck> {
  const eh = emailHash(email);
  const ch = codeHash(email, code);
  if (!eh || !ch) return "expired";
  const supabase = getServiceClient();
  const { data, error } = await supabase
    .from("email_sign_in_codes")
    .select("code_hash, attempts, expires_at")
    .eq("email_hash", eh)
    .maybeSingle();
  if (error) throw error;
  const row = data as { code_hash: string; attempts: number; expires_at: string } | null;
  if (!row) return "expired";

  const remove = async () => {
    const { error: delErr } = await supabase.from("email_sign_in_codes").delete().eq("email_hash", eh);
    if (delErr) throw delErr;
  };
  if (new Date(row.expires_at).getTime() < Date.now() || row.attempts >= MAX_CODE_ATTEMPTS) {
    await remove();
    return "expired";
  }

  const a = Buffer.from(row.code_hash);
  const b = Buffer.from(ch);
  if (a.length === b.length && timingSafeEqual(a, b)) {
    await remove();
    return "ok";
  }
  const attempts = row.attempts + 1;
  if (attempts >= MAX_CODE_ATTEMPTS) {
    await remove();
  } else {
    const { error: upErr } = await supabase.from("email_sign_in_codes").update({ attempts }).eq("email_hash", eh);
    if (upErr) throw upErr;
  }
  return "wrong";
}

// Send the code. Throws when the mail service refuses, so the route can answer with an
// error instead of telling the person a code is on its way.
export async function sendCodeEmail(email: string, code: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.SPARKZ_EMAIL_FROM?.trim();
  if (!apiKey || !from) throw new Error("email sign-in is not configured");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      from,
      to: [normalizeEmail(email)],
      subject: `Your Sparkz sign-in code: ${code}`,
      text: [
        `Your Sparkz sign-in code is ${code}.`,
        "",
        "Type it in Sparkz within 10 minutes. If you did not ask for it, you can ignore this email.",
      ].join("\n"),
    }),
  });
  if (!res.ok) throw new Error(`email send failed with status ${res.status}`);
}
