import type { NextRequest } from "next/server";
import { songchainnLink as currentSongchainnLink } from "@/lib/songchainn-site";
import { z } from "zod";
import { safeEqual } from "@/lib/safe-equal";

// SONGCHAINN as a Sparkz partner (Zaal, 2 Dec 2026: "Making hearths also available as
// sparkz is great", "Very modular"). songchainn.com's server sends SPARKZ_SONGCHAINN_TOKEN
// in the x-sparkz-partner-token header to:
//   - open a creator Hearth for an artist it has verified (one per artist, idempotent), and
//   - light Sparks on the songchainn Hearth ("<artist> joined SONGCHAINN") and on the
//     Hearths it opened (each released song).
//
// SCOPED ON PURPOSE. This is NOT admin and never goes through isAdmin(): isAdmin passes
// requireHearthOwner and the token-launch gate, so a partner token there could launch
// coins on any Hearth. It opens only the two /api/partners/songchainn routes, and only for
// the songchainn Hearth and Hearths whose metadata.partner is "songchainn". It cannot
// approve a Hearth (they open as review: "pending", Zaal approves), cannot launch a token
// or deploy an Empire, cannot edit a Hearth's owner once set, and cannot touch any other
// Hearth. SONGCHAINN's own keys stay in SONGCHAINN; this token is the only shared secret.

export const PARTNER_TOKEN_HEADER = "x-sparkz-partner-token";
export const SONGCHAINN_PARTNER = "songchainn";

/** True only when SPARKZ_SONGCHAINN_TOKEN is set and the header matches it exactly. */
export function hasSongchainnToken(req: NextRequest): boolean {
  const expected = process.env.SPARKZ_SONGCHAINN_TOKEN;
  if (typeof expected !== "string" || expected.length < 32) return false;
  const sent = req.headers.get(PARTNER_TOKEN_HEADER) ?? "";
  return sent.length > 0 && safeEqual(sent, expected);
}

/** The slug of SONGCHAINN's own Hearth, opened by an admin by hand. */
export function songchainnHearthSlug(): string {
  return process.env.SPARKZ_SONGCHAINN_HEARTH_SLUG || "songchainn";
}

/**
 * The slug of the ZAO Music collective's parent Hearth, opened by an admin by hand (doc
 * 2759). Artist Hearths SONGCHAINN opens for its ZAO Music artists sit under it.
 */
export function zaoMusicHearthSlug(): string {
  return process.env.SPARKZ_ZAO_MUSIC_HEARTH_SLUG || "zao-music";
}

/**
 * Is this a project, for the lists of Hearths (Home, Explore, the checklist)? Every Hearth is,
 * except the musicians SONGCHAINN opened one for: those are shown on SONGCHAINN's own page and in one strip on Home, so
 * the lists hold SONGCHAINN once instead of every artist beside it (Ernest, 27 Dec 2026).
 * The mark is the one loadLitHearths reads. Search and an artist's own page do not use this.
 * It needs the stored metadata: publicHearth() strips the mark.
 */
export function isProjectHearth(h: { slug: string; metadata?: unknown }): boolean {
  if (h.slug === songchainnHearthSlug()) return true;
  return (h.metadata as { partner?: unknown } | null | undefined)?.partner !== SONGCHAINN_PARTNER;
}

/** May the partner token light Sparks on this Hearth? The songchainn Hearth or one it opened. */
export function isSongchainnScoped(h: { slug: string; metadata?: unknown }): boolean {
  if (h.slug === songchainnHearthSlug()) return true;
  return (h.metadata as { partner?: unknown } | null | undefined)?.partner === SONGCHAINN_PARTNER;
}

// Links on these Hearths and Sparks point back at songchainn.com: SONGCHAINN stays the
// product, Sparkz mirrors it (research doc 2756). The old songchainn.xyz is still taken, so a
// SONGCHAINN server that has not moved yet keeps working; it is saved as songchainn.com.
const songchainnLink = z
  .string()
  .url()
  .max(500)
  .refine((u) => /^https:\/\/(www\.)?songchainn\.(com|xyz)(\/|$)/i.test(u), "Links must be https://songchainn.com pages.")
  .transform(currentSongchainnLink);

const httpsUrl = z.string().url().max(500).refine((u) => u.startsWith("https://"), "Must be https.");

export const partnerHearthSchema = z
  .object({
    /** SONGCHAINN's artist id: the key that keeps this idempotent. */
    artist_id: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/),
    name: z.string().trim().min(1).max(80),
    bio: z.string().trim().max(500).optional(),
    // A picture on the lapsed address is saved on songchainn.com, like a link.
    image: httpsUrl.transform(currentSongchainnLink).optional(),
    link: songchainnLink,
    /** The artist's own wallet: owns and runs the Hearth, no Farcaster needed. */
    owner_wallet: z
      .string()
      .regex(/^0x[0-9a-fA-F]{40}$/)
      .transform((v) => v.toLowerCase())
      .optional(),
    /**
     * The collective this artist releases with. Only ZAO Music for now, and only a name,
     * never a Hearth id: the partner token can attach a Hearth to this one parent, no other.
     */
    collective: z.enum(["zao-music"]).optional(),
  })
  .strict();

export const partnerSparkSchema = z
  .object({
    hearth_slug: z.string().trim().min(1).max(64).regex(/^[a-z0-9-]+$/),
    /** SONGCHAINN's id for what this Spark mirrors (artist join, song): keeps it idempotent. */
    external_id: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9:_-]+$/),
    // No nft or bounty: those carry money flows SONGCHAINN does not run through Sparkz.
    // A token Spark only links to a coin that already exists; nothing launches here.
    kind: z.enum(["moment", "event", "token"]),
    title: z.string().trim().min(1).max(120),
    body: z.string().trim().max(2000).optional(),
    link: songchainnLink,
  })
  .strict();
