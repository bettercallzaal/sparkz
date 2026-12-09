// Several images on one bounty, like a poidh album. poidh stores a bounty's text on chain and
// keeps album grouping in its own app, so the part Sparkz can do from the owner's wallet is:
// upload each image to Sparkz's existing public storage (POST /api/upload, owner only, PNG,
// JPEG, WebP or GIF, 2 MB each) and list the image links at the end of the bounty description,
// which is what gets signed. The owner sees the exact text before signing.

export const MAX_BOUNTY_IMAGES = 6;
export const MAX_BOUNTY_IMAGE_BYTES = 2 * 1024 * 1024;
export const BOUNTY_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const MAX_DESCRIPTION_CHARS = 4000; // same cap as createBountyFormSchema

const HEADING = "Images:";

// Only plain https links; anything else (data:, javascript:, http:, spaces) is dropped.
export function cleanImageUrls(urls: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of urls) {
    const u = raw.trim();
    if (!/^https:\/\/[^\s<>"']+$/.test(u) || seen.has(u)) continue;
    seen.add(u);
    out.push(u);
    if (out.length >= MAX_BOUNTY_IMAGES) break;
  }
  return out;
}

// The description that is signed: the owner's text, then the image list. Returns null when
// the result would be over the description cap, so the form can say so instead of cutting it.
export function descriptionWithImages(description: string, urls: string[]): string | null {
  const clean = cleanImageUrls(urls);
  const base = description.trim();
  const full = clean.length === 0 ? base : `${base}\n\n${HEADING}\n${clean.join("\n")}`;
  return full.length <= MAX_DESCRIPTION_CHARS ? full : null;
}

// Client-side pick check before any upload: type, size and how many fit.
export function checkImagePick(files: { type: string; size: number }[], alreadyHave: number): string | null {
  if (alreadyHave + files.length > MAX_BOUNTY_IMAGES) return `A bounty can have up to ${MAX_BOUNTY_IMAGES} images.`;
  for (const f of files) {
    if (!BOUNTY_IMAGE_TYPES.includes(f.type)) return "Use PNG, JPEG, WebP or GIF images.";
    if (f.size > MAX_BOUNTY_IMAGE_BYTES) return "Each image must be 2 MB or smaller.";
  }
  return null;
}
