// Takes the metadata out of a picture before /api/upload makes it public (ORD-2511): a
// phone photo carries GPS position, time and device. Nothing is decoded or re-encoded:
// the file is walked block by block and only what is needed to draw it is copied, so the
// pixels, the type and animation are unchanged and the file does not grow. Anything not on
// a keep list goes, including bytes after the end of the image. The one thing carried over
// from EXIF is the orientation, rewritten on its own, so a sideways photo still shows
// upright. Returns null when the file cannot be read through; the caller must then refuse
// it rather than store it as it came.

type Bytes = Uint8Array;
type Image = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

const text = (b: Bytes, at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));
const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function join(parts: Bytes[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function u32(n: number, little: boolean): Bytes {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, little);
  return b;
}

// The orientation (2 to 8) of an EXIF block, or null when it is upright or unreadable.
function orientationOf(exif: Bytes): number | null {
  const tiff = text(exif, 0, 6) === "Exif\0\0" ? exif.subarray(6) : exif;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const order = text(tiff, 0, 2);
  if (tiff.length < 8 || (order !== "II" && order !== "MM")) return null;
  const little = order === "II";
  const ifd = view.getUint32(4, little);
  if (ifd + 2 > tiff.length) return null;
  const count = view.getUint16(ifd, little);
  for (let i = 0; i < count; i++) {
    const at = ifd + 2 + i * 12;
    if (at + 12 > tiff.length) return null;
    if (view.getUint16(at, little) !== 0x0112) continue;
    const value = view.getUint16(at + 8, little);
    return value >= 2 && value <= 8 ? value : null;
  }
  return null;
}

// A TIFF block whose only entry is the orientation.
const orientationTiff = (o: number) =>
  new Uint8Array([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);

function jpegSegment(marker: number, payload: Bytes): Bytes {
  const len = payload.length + 2;
  return join([new Uint8Array([0xff, marker, len >> 8, len & 0xff]), payload]);
}

function stripJpeg(b: Bytes): Uint8Array<ArrayBuffer> | null {
  const parts: Bytes[] = [];
  let orientation: number | null = null;
  let at = 2;
  while (at + 2 <= b.length) {
    if (b[at] !== 0xff) return null;
    const marker = b[at + 1];
    if (marker === 0xff) {
      at += 1; // fill byte
      continue;
    }
    if (marker === 0xd9) {
      const exif = orientation
        ? [jpegSegment(0xe1, join([ascii("Exif\0\0"), orientationTiff(orientation)]))]
        : [];
      // A JFIF header has to come first, so the orientation goes after it.
      const first = parts[0]?.[1] === 0xe0 ? 1 : 0;
      return join([b.subarray(0, 2), ...parts.slice(0, first), ...exif, ...parts.slice(first), b.subarray(at, at + 2)]);
    }
    const len = (b[at + 2] << 8) | b[at + 3];
    let end = at + 2 + len;
    if (len < 2 || end > b.length) return null;
    const payload = b.subarray(at + 4, end);

    if (marker === 0xe1 && text(payload, 0, 6) === "Exif\0\0") {
      orientation ??= orientationOf(payload);
    } else if (marker === 0xe0) {
      // JFIF keeps its pixel density and loses its thumbnail.
      if (text(payload, 0, 5) === "JFIF\0" && payload.length >= 14) {
        parts.push(jpegSegment(0xe0, join([payload.subarray(0, 12), new Uint8Array(2)])));
      }
    } else if (marker >= 0xe1 && marker <= 0xef) {
      // Colour only: the ICC profile, and Adobe's colour transform flag.
      const icc = marker === 0xe2 && text(payload, 0, 12) === "ICC_PROFILE\0";
      const adobe = marker === 0xee && text(payload, 0, 5) === "Adobe";
      if (icc || adobe) parts.push(b.subarray(at, end));
    } else if (marker >= 0xc0 && marker <= 0xdf) {
      // Frame, tables and scans. A scan's compressed data runs to the next real marker.
      if (marker === 0xda) {
        while (end + 1 < b.length) {
          const next = b[end + 1];
          if (b[end] === 0xff && next !== 0x00 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break;
          end += 1;
        }
      }
      parts.push(b.subarray(at, end));
    }
    // Everything else (comments, JPEG extensions) is dropped.
    at = end;
  }
  return null;
}

function crc32(b: Bytes): number {
  let c = 0xffffffff;
  for (const byte of b) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

const PNG_KEEP = new Set(
  "IHDR PLTE IDAT IEND tRNS cHRM gAMA iCCP sBIT sRGB cICP mDCV cLLI bKGD pHYs sPLT hIST acTL fcTL fdAT".split(" "),
);

function stripPng(b: Bytes): Uint8Array<ArrayBuffer> | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts: Bytes[] = [];
  let orientation: number | null = null;
  let at = 8;
  while (at + 12 <= b.length) {
    const end = at + 12 + view.getUint32(at);
    if (end > b.length) return null;
    const type = text(b, at + 4, 4);
    if (type === "eXIf") orientation ??= orientationOf(b.subarray(at + 8, end - 4));
    if (PNG_KEEP.has(type)) parts.push(b.subarray(at, end));
    if (type === "IEND") {
      if (orientation) {
        const body = join([ascii("eXIf"), orientationTiff(orientation)]);
        parts.splice(1, 0, join([u32(body.length - 4, false), body, u32(crc32(body), false)]));
      }
      return join([b.subarray(0, 8), ...parts]);
    }
    at = end;
  }
  return null;
}

// The RIFF chunks in b, as name and payload, or null if one runs past the end.
function chunks(b: Bytes): { type: string; data: Bytes }[] | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: { type: string; data: Bytes }[] = [];
  let at = 0;
  while (at < b.length) {
    if (at + 8 > b.length) return null;
    const len = view.getUint32(at + 4, true);
    if (at + 8 + len > b.length) return null;
    out.push({ type: text(b, at, 4), data: b.subarray(at + 8, at + 8 + len) });
    at += 8 + len + (len % 2);
  }
  return out;
}

const chunk = (type: string, data: Bytes) =>
  join([ascii(type), u32(data.length, true), data, new Uint8Array(data.length % 2)]);

const FRAME_KEEP = new Set(["ALPH", "VP8 ", "VP8L"]);
const WEBP_KEEP = new Set([...FRAME_KEEP, "VP8X", "ICCP", "ANIM", "ANMF"]);

function stripWebp(b: Bytes): Uint8Array<ArrayBuffer> | null {
  const size = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(4, true);
  if (size < 4 || 8 + size > b.length) return null;
  const all = chunks(b.subarray(12, 8 + size));
  if (!all) return null;
  const exif = all.find((c) => c.type === "EXIF");
  const extended = all.some((c) => c.type === "VP8X");
  const orientation = exif && extended ? orientationOf(exif.data) : null;

  const parts: Bytes[] = [];
  for (const { type, data } of all) {
    if (!WEBP_KEEP.has(type)) continue;
    if (type === "VP8X") {
      if (data.length < 10) return null;
      const header = data.slice();
      header[0] = (header[0] & ~0x0c) | (orientation ? 0x08 : 0); // no XMP; EXIF only if rewritten
      parts.push(chunk(type, header));
    } else if (type === "ANMF") {
      // An animation frame: 16 bytes of placement, then chunks of its own.
      const inner = data.length >= 16 ? chunks(data.subarray(16)) : null;
      if (!inner) return null;
      const kept = inner.filter((c) => FRAME_KEEP.has(c.type)).map((c) => chunk(c.type, c.data));
      parts.push(chunk(type, join([data.subarray(0, 16), ...kept])));
    } else {
      parts.push(chunk(type, data));
    }
  }
  if (orientation) parts.push(chunk("EXIF", orientationTiff(orientation)));
  const body = join([ascii("WEBP"), ...parts]);
  return join([ascii("RIFF"), u32(body.length, true), body]);
}

// The index after a run of GIF sub-blocks and its zero terminator, or -1.
function afterSubBlocks(b: Bytes, at: number): number {
  while (at < b.length) {
    if (b[at] === 0) return at + 1;
    at += b[at] + 1;
  }
  return -1;
}

const tableBytes = (flags: number) => (flags & 0x80 ? 3 * (2 << (flags & 7)) : 0);
const GIF_APPS = new Set(["NETSCAPE2.0", "ANIMEXTS1.0", "ICCRGBG1012"]); // looping and colour

function stripGif(b: Bytes): Uint8Array<ArrayBuffer> | null {
  let at = 13 + tableBytes(b[10]);
  if (at > b.length) return null;
  const parts: Bytes[] = [b.subarray(0, at)];
  let control: Bytes | null = null; // a graphic control block waits for its image
  while (at < b.length) {
    const start = at;
    if (b[at] === 0x3b) return join([...parts, b.subarray(at, at + 1)]);
    if (b[at] === 0x2c) {
      if (at + 10 > b.length) return null;
      at = afterSubBlocks(b, at + 10 + tableBytes(b[at + 9]) + 1);
      if (at < 0) return null;
      if (control) parts.push(control);
      control = null;
      parts.push(b.subarray(start, at));
    } else if (b[at] === 0x21) {
      const label = b[at + 1];
      at = afterSubBlocks(b, at + 2);
      if (at < 0) return null;
      if (label === 0xf9) control = b.subarray(start, at);
      else if (label === 0x01) control = null; // plain text: dropped along with its control block
      else if (label === 0xff && b[start + 2] === 11 && GIF_APPS.has(text(b, start + 3, 11))) {
        parts.push(b.subarray(start, at));
      }
    } else {
      return null;
    }
  }
  return null;
}

const STRIP: Record<Image, (b: Bytes) => Uint8Array<ArrayBuffer> | null> = {
  "image/jpeg": stripJpeg,
  "image/png": stripPng,
  "image/webp": stripWebp,
  "image/gif": stripGif,
};

// `type` must already match the file's first bytes (lib/image-sniff.ts).
export function stripMetadata(bytes: Bytes, type: Image): Uint8Array<ArrayBuffer> | null {
  return STRIP[type](bytes);
}
