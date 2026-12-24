import type { NextRequest } from "next/server";
import { put } from "@vercel/blob";
import { dbBackend, getServiceClient } from "@/lib/supabase/server";
import { ok, badRequest, serverError, forbidCrossSite, tooManyRequests } from "@/lib/http";
import { isAdmin, requireAdmin, requireHearthOwner } from "@/lib/auth";
import { HEARTH_UPLOAD_LIMIT, releaseOrLog, reserveHearthUpload } from "@/lib/upload-cap";
import { sniffImage } from "@/lib/image-sniff";
import { stripMetadata } from "@/lib/image-strip";

const BUCKET = "empire-logos";
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB
// Raster images only. SVG is intentionally excluded: it can carry embedded script,
// and this bucket is PUBLIC, so an uploaded SVG is a stored-XSS / phishing hosting
// vector. The object key extension is derived from this validated MIME map - never
// from the caller-supplied filename (which could smuggle a "/" into the key).
const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

// POST /api/upload - multipart form with a single `file`. Uploads to public storage
// (server-side) and returns the public URL:
//   SPARKZ_DB=neon -> the public Vercel Blob store sparkz-blob (BLOB_READ_WRITE_TOKEN),
//                     under the same empire-logos/ prefix;
//   unset          -> the public Supabase bucket empire-logos, as before.
// Who may upload:
//   - an admin, with no hearth_id (the empire launcher logo);
//   - the owner of a Hearth (or an admin), with a `hearth_id` field: the Hearth's
//     picture, from the Manage page. requireHearthOwner checks the verified session.
// The file's first bytes must match an accepted image type (lib/image-sniff.ts); the
// browser-declared File.type alone is not trusted. What gets stored is never the file as it
// came: its metadata (GPS, time, device) is removed first (lib/image-strip.ts).
// A Hearth owner may upload HEARTH_UPLOAD_LIMIT pictures per Hearth per rolling day
// (lib/upload-cap.ts, counted in Postgres); the next answers 429. Admins are not capped.
export async function POST(req: NextRequest) {
  // Defence in depth (issue #381): refuse a cross-site POST with 403 before anything else.
  const crossSite = forbidCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const form = await req.formData().catch(() => null);
    const hearthId = form?.get("hearth_id");
    if (typeof hearthId === "string" && hearthId) {
      if (!/^[0-9a-f-]{36}$/i.test(hearthId)) return badRequest("bad hearth_id");
      const denied = await requireHearthOwner(req, hearthId);
      if (denied) return denied;
    } else {
      const denied = requireAdmin(req);
      if (denied) return denied;
    }

    const file = form?.get("file");
    if (!(file instanceof File)) return badRequest("no file");
    if (file.size > MAX_BYTES) return badRequest("file too large (max 2MB)");
    const ext = EXT_BY_MIME[file.type];
    if (!ext) return badRequest("unsupported image type (png, jpeg, webp, gif)");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffImage(bytes);
    if (!type || type !== file.type) return badRequest("the file is not a valid image of that type");
    const stripped = stripMetadata(bytes, type);
    if (!stripped) return badRequest("the image is damaged and could not be processed");
    const picture = new Blob([stripped], { type });

    // Counted only once the file is valid, so a rejected file does not use up the day.
    let reservation: string | null = null;
    if (typeof hearthId === "string" && hearthId && !isAdmin(req)) {
      const reserved = await reserveHearthUpload(hearthId);
      if (!reserved.ok) {
        const hours = Math.max(1, Math.ceil(reserved.retryAfterSeconds / 3600));
        const res = tooManyRequests(
          `This Hearth has reached its ${HEARTH_UPLOAD_LIMIT} uploads in a day. Try again in about ${hours} hour${hours === 1 ? "" : "s"}.`,
        );
        res.headers.set("Retry-After", String(reserved.retryAfterSeconds));
        return res;
      }
      reservation = reserved.id;
    }

    try {
      return await store(picture, type, ext);
    } catch (err) {
      if (reservation) await releaseOrLog(reservation);
      throw err;
    }
  } catch (err) {
    return serverError(err, "upload.POST");
  }
}

async function store(picture: Blob, type: string, ext: string) {
  const key = `${crypto.randomUUID()}.${ext}`;

  if (dbBackend() === "neon") {
    // A random key and addRandomSuffix off: the name is ours, never the caller's, and an
    // existing blob is never overwritten (put refuses by default).
    const blob = await put(`${BUCKET}/${key}`, picture, { access: "public", contentType: type, addRandomSuffix: false });
    return ok({ url: blob.url }, 201);
  }

  const supabase = getServiceClient();
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(key, picture, { contentType: type, upsert: false });
  if (error) throw error;

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(key);
  return ok({ url: data.publicUrl }, 201);
}
