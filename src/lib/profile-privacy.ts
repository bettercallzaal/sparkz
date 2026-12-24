// ORD-1176 profile privacy (migration 0038). Pure rules, unit-tested as a truth table.
//
// Zaal, 2 Dec 2026: every wallet is hidden by default, a person sets a nickname that is
// what others see, and each wallet and the profile itself is Public, Friends only or
// Private. Friends means mutual follows (migration 0016).
// Zaal, 10 Dec 2026 (ORD-1710, newer): Sparkz is not private by default, so a profile
// starts Public. Wallets still start Private. The "private backer" switch (ORD-1710,
// lib/backer-privacy-rows.ts) wins over everything here on backer lists.
import { z } from "zod";

export const VISIBILITIES = ["public", "friends", "private"] as const;
export type Visibility = (typeof VISIBILITIES)[number];
export const visibilitySchema = z.enum(VISIBILITIES);

// What a person has not set.
export const DEFAULT_PROFILE_VISIBILITY: Visibility = "public";
export const DEFAULT_WALLET_VISIBILITY: Visibility = "private";

// How the viewer stands to the person whose data it is.
export interface Relationship {
  isOwner: boolean;
  // Mutual follows: each follows the other.
  isFriend: boolean;
  // Either one has blocked the other (migration 0009).
  blocked: boolean;
}

export const STRANGER: Relationship = { isOwner: false, isFriend: false, blocked: false };

// The most restrictive of the levels given. A wallet is capped by its profile: a Public
// wallet on a Private profile is Private.
export function strictest(levels: readonly Visibility[]): Visibility {
  if (levels.includes("private")) return "private";
  if (levels.includes("friends")) return "friends";
  return "public";
}

// The one decision: may this viewer see a thing guarded by these levels? The owner sees
// everything; a block either way hides everything; otherwise the strictest level decides.
export function canSee(rel: Relationship, levels: readonly Visibility[]): boolean {
  if (rel.isOwner) return true;
  if (rel.blocked) return false;
  const level = strictest(levels.length ? levels : ["private"]);
  if (level === "public") return true;
  if (level === "friends") return rel.isFriend;
  return false;
}

// What others see in place of a person they may not see.
// The same words maskBacker uses (lib/sanitize.ts), so every surface reads alike.
export const HIDDEN_PERSON = "a supporter";

// Names that would read as one of the site's own labels ("a supporter", "user #5",
// "Farcaster fid 1") or as Sparkz itself, however they are spaced. ENS names and other
// people's Farcaster usernames are refused in /api/profile/privacy, which knows the caller.
export function isReservedNickname(nickname: string): boolean {
  const plain = nickname.toLowerCase().replace(/[^a-z0-9]/g, "");
  return /^(a)?supporter$|^user\d+$|^(farcaster)?fid\d+$/.test(plain) || plain.includes("sparkz");
}

// 2 to 32 characters, letters, digits, spaces, dot, dash and underscore, starting with a
// letter or digit. Nothing that reads as a wallet ("0x...") or a handle ("@...").
export const nicknameSchema = z
  .string()
  .trim()
  .min(2)
  .max(32)
  .regex(/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/, "Use letters, numbers, spaces, dots, dashes or underscores.")
  .refine((s) => !/^0x/i.test(s), "A nickname cannot look like a wallet address.")
  .refine((s) => !isReservedNickname(s), "That nickname is reserved.");

// A lowercased 0x address, or null.
export function normalizeAddress(value: string): string | null {
  const a = value.trim().toLowerCase();
  return /^0x[0-9a-f]{40}$/.test(a) ? a : null;
}

export function shortWallet(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

// What others see of one person, given what the viewer may see. Nickname first, then the
// Farcaster @username (already public on Farcaster), then the FID when the name could not
// be read, then the person's own wallet only when its owner made it visible to this
// viewer, else "a supporter". Never falls back to a wallet the owner did not open up.
export function personLabel(input: {
  nickname: string | null;
  username: string | null;
  fid?: number | null;
  visibleWallet: string | null;
}): string {
  if (input.nickname) return input.nickname;
  if (input.username) return `@${input.username}`;
  if (input.fid) return `Farcaster fid ${input.fid}`;
  if (input.visibleWallet) return shortWallet(input.visibleWallet);
  return HIDDEN_PERSON;
}
