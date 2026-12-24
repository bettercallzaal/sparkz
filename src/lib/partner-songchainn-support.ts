import { createHmac } from "node:crypto";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { forbidCrossSite, ok, serverError, zodError } from "@/lib/http";
import { sessionClaims, type SessionClaims } from "@/lib/session";
import { boosterId, boosterIds } from "@/lib/boost-state";
import { PARTNER_TOKEN_HEADER } from "@/lib/partner-songchainn";

// Handler for POST /api/partners/songchainn/support: a signed-in person backs one SONGCHAINN
// song (a Spark on an artist's Hearth) or a SONGCHAINN artist, from Sparkz, and it counts on
// SONGCHAINN too (IMan, 13 Dec 2026: "supporting a spark (song) counts on songchainn").
//
// It is a free support signal, like a boost: no money moves. Sparkz stores nothing new; the
// backing is sent server to server to SONGCHAINN's sparkz-support function with the partner
// token both sides already hold (SPARKZ_SONGCHAINN_TOKEN), which never reaches the browser.
// SONGCHAINN keeps one backing per person per song or artist, so repeating it is a no-op.
//
// The person is named to SONGCHAINN only by a keyed hash of their Sparkz backer id (never a
// FID, email or account id), plus their wallet when they signed in with one, so somebody who
// backs the same song on both sites with the same wallet counts once.
//
//   { kind: "song" | "artist", id } -> { counted: boolean, backerIds: string[] }
//
// backerIds are the signed-in person's own ids, the ones this request was accepted under, so
// the browser remembers "Backed" for them even if the account changes before it hears back.

export const SONGCHAINN_SUPPORT_URL = "https://wsjhbfmzbonxmxaaassu.supabase.co/functions/v1/sparkz-support";

export const supportSchema = z
  .object({
    kind: z.enum(["song", "artist"]),
    /** SONGCHAINN's song or artist id, as its feeds give it. */
    id: z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/),
  })
  .strict();

/** The key SONGCHAINN dedupes on: stable per person, and not reversible without Sparkz's salt. */
export function backerKey(claims: SessionClaims | null, salt: string | undefined): string | null {
  const id = boosterId(claims);
  if (!id) return null;
  if (!salt) throw new Error("RATE_LIMIT_SALT is not set; refusing to key backers without a salt");
  return createHmac("sha256", salt).update(`songchainn-backer:${id}`).digest("hex");
}

type Send = (url: string, init: RequestInit) => Promise<Response>;

export async function handleSupport(req: NextRequest, send: Send = fetch) {
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const parsed = supportSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return zodError(parsed.error);

    // Identity comes from the session cookie only, never from the body.
    const claims = sessionClaims(req);
    const key = backerKey(claims, process.env.RATE_LIMIT_SALT);
    if (!key) return NextResponse.json({ ok: false, error: "Sign in to back this" }, { status: 401 });

    const token = process.env.SPARKZ_SONGCHAINN_TOKEN;
    if (typeof token !== "string" || token.length < 32) throw new Error("SPARKZ_SONGCHAINN_TOKEN is not set");

    const res = await send(SONGCHAINN_SUPPORT_URL, {
      method: "POST",
      headers: { "content-type": "application/json", [PARTNER_TOKEN_HEADER]: token },
      body: JSON.stringify({
        kind: parsed.data.kind,
        id: parsed.data.id,
        backer_key: key,
        ...(claims?.address ? { wallet: claims.address } : {}),
      }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; counted?: boolean } | null;
    if (res.status === 404) return NextResponse.json({ ok: false, error: "That is not on SONGCHAINN any more." }, { status: 404 });
    // A failure on SONGCHAINN's side is an error here, never a quiet success.
    if (!res.ok || json?.ok !== true) throw new Error(`songchainn support answered ${res.status}`);
    return ok({ counted: json.counted === true, backerIds: boosterIds(claims) });
  } catch (err) {
    return serverError(err, "partners.songchainn.support");
  }
}
