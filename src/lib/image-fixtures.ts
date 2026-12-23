// Test-only pictures, made for these tests: a 4x2 red rectangle in each accepted type,
// with invented metadata spliced in. No real photo and no real location.

import { deflateSync, inflateSync } from "node:zlib";

const b64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));
const ascii = (s: string) => new Uint8Array(Buffer.from(s, "latin1"));
const join = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));

const u32le = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return new Uint8Array(b);
};
const u32be = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return new Uint8Array(b);
};

export const FAKE_SECRETS = ["FAKEGPS-12.3456N", "FAKEDEVICE-Phone9", "2001:02:03 04:05:06"];

// A little-endian TIFF block: IFD0 holds Model, Orientation, DateTime and a GPS IFD
// pointer; the GPS IFD holds one text entry (GPSProcessingMethod).
export function fakeExif(orientation = 6): Uint8Array {
  const [gps, model, date] = FAKE_SECRETS.map((s) => ascii(`${s}\0`));
  const t = Buffer.alloc(8 + 2 + 4 * 12 + 4 + 2 + 12 + 4);
  t.write("II*\0", 0, "latin1");
  t.writeUInt32LE(8, 4);
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    t.writeUInt16LE(tag, at);
    t.writeUInt16LE(type, at + 2);
    t.writeUInt32LE(count, at + 4);
    t.writeUInt32LE(value, at + 8);
  };
  const gpsIfd = 8 + 2 + 4 * 12 + 4;
  const data = t.length;
  t.writeUInt16LE(4, 8);
  entry(10, 0x0110, 2, model.length, data);
  entry(22, 0x0112, 3, 1, orientation);
  entry(34, 0x0132, 2, date.length, data + model.length);
  entry(46, 0x8825, 4, 1, gpsIfd);
  t.writeUInt16LE(1, gpsIfd);
  entry(gpsIfd + 2, 0x001b, 7, gps.length, data + model.length + date.length);
  return join(new Uint8Array(t), model, date, gps);
}

export const jpegSegment = (marker: number, payload: Uint8Array) =>
  join(new Uint8Array([0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]), payload);

export const PLAIN_JPEG = () =>
  b64(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDl6KKK8c/Rz//Z",
  );
export const PLAIN_PNG = () =>
  b64("iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAFElEQVR4nGM8oaHBAANMcBYDAwMAGy4BHP+20PwAAAAASUVORK5CYII=");
export const PLAIN_WEBP = () => b64("UklGRjoAAABXRUJQVlA4IC4AAACQAQCdASoEAAIAAUAmJaACdLoAA5gA/vCbQ/4DdfFtMv/ucD/uyf/2yf+pAAAA");
export const PLAIN_GIF = () => b64("R0lGODdhBAACAIEAAMgoKAAAAAAAAAAAACwAAAAABAACAAAIBwABCBwoMCAAOw==");

// EXIF, XMP and a comment after SOI; a second "picture" with metadata after EOI, as
// phones append for depth maps and motion photos.
export function JPEG_WITH_GPS(orientation = 6): Uint8Array<ArrayBuffer> {
  const jpg = PLAIN_JPEG();
  return join(
    jpg.subarray(0, 2),
    jpegSegment(0xe1, join(ascii("Exif\0\0"), fakeExif(orientation))),
    jpegSegment(0xe1, ascii(`http://ns.adobe.com/xap/1.0/\0<x>${FAKE_SECRETS[0]}</x>`)),
    jpegSegment(0xfe, ascii(FAKE_SECRETS[1])),
    jpg.subarray(2),
    jpegSegment(0xe1, join(ascii("Exif\0\0"), fakeExif())),
  );
}

export const pngChunk = (type: string, data: Uint8Array) =>
  join(u32be(data.length), ascii(type), data, u32be(0)); // the CRC of a dropped chunk is never read

export function PNG_WITH_GPS(orientation = 6): Uint8Array<ArrayBuffer> {
  const png = PLAIN_PNG();
  const ihdrEnd = 8 + 25;
  return join(
    png.subarray(0, ihdrEnd),
    pngChunk("eXIf", fakeExif(orientation)),
    pngChunk("tEXt", ascii(`Comment\0${FAKE_SECRETS[0]}`)),
    pngChunk("iTXt", ascii(`XML:com.adobe.xmp\0\0\0\0\0${FAKE_SECRETS[1]}`)),
    png.subarray(ihdrEnd),
    ascii(FAKE_SECRETS[2]), // after IEND
  );
}

export const webpChunk = (type: string, data: Uint8Array) =>
  join(ascii(type), u32le(data.length), data, new Uint8Array(data.length % 2));
export const riff = (...chunks: Uint8Array[]) => {
  const body = join(ascii("WEBP"), ...chunks);
  return join(ascii("RIFF"), u32le(body.length), body);
};

export function WEBP_WITH_GPS(orientation = 6): Uint8Array<ArrayBuffer> {
  const image = PLAIN_WEBP().subarray(12);
  // flags 0x08 EXIF, 0x04 XMP; then width-1 and height-1 in 24 bits
  const vp8x = new Uint8Array([0x0c, 0, 0, 0, 3, 0, 0, 1, 0, 0]);
  return riff(
    webpChunk("VP8X", vp8x),
    image,
    webpChunk("EXIF", fakeExif(orientation)),
    webpChunk("XMP ", ascii(FAKE_SECRETS[0])),
  );
}

// A comment extension and an XMP application extension before the image, and a loop
// extension that must survive.
export function GIF_WITH_GPS(): Uint8Array<ArrayBuffer> {
  const gif = PLAIN_GIF();
  const head = 13 + 3 * 4; // header, screen descriptor, 4-colour table
  const block = (s: string) => join(new Uint8Array([s.length]), ascii(s));
  const end = new Uint8Array([0]);
  return join(
    gif.subarray(0, head),
    new Uint8Array([0x21, 0xff]), block("NETSCAPE2.0"), new Uint8Array([3, 1, 0, 0]), end,
    new Uint8Array([0x21, 0xfe]), block(FAKE_SECRETS[0]), block(FAKE_SECRETS[2]), end,
    new Uint8Array([0x21, 0xff]), block("XMP DataXMP"), block(FAKE_SECRETS[1]), end,
    gif.subarray(head),
    ascii(FAKE_SECRETS[0]), // after the trailer
  );
}

// An ICC profile that names a person in every place a profile has room for text: the
// header, the description, copyright and device tags, a private tag, the padding between
// tags and after the last one. The one colour tag (wtpt) is what has to survive.
export const FAKE_OWNER = "FAKEOWNER-Studio";
export const ICC_WHITE = join(ascii("XYZ \0\0\0\0"), u32be(0xf6d6), u32be(0x10000), u32be(0xd32d));

const utf16be = (s: string) => new Uint8Array(Buffer.from(s, "utf16le").swap16());
const mluc = (s: string) =>
  join(ascii("mluc\0\0\0\0"), u32be(1), u32be(12), ascii("enUS"), u32be(s.length * 2), u32be(28), utf16be(s));

export function ICC_PROFILE(): Uint8Array<ArrayBuffer> {
  const tags: [string, Uint8Array][] = [
    ["desc", mluc(FAKE_OWNER)],
    ["cprt", ascii(`text\0\0\0\0${FAKE_OWNER}\0`)],
    ["dmnd", mluc(FAKE_OWNER)],
    ["zzzz", ascii(`text\0\0\0\0${FAKE_OWNER}\0`)],
    ["wtpt", ICC_WHITE],
  ];
  let at = 128 + 4 + 12 * tags.length;
  const table: Uint8Array[] = [];
  const data: Uint8Array[] = [];
  for (const [name, body] of tags) {
    table.push(join(ascii(name), u32be(at), u32be(body.length)));
    const padded = join(body, ascii("FAKE"), new Uint8Array((4 - (body.length % 4)) % 4));
    data.push(padded);
    at += padded.length;
  }
  const out = join(new Uint8Array(128), u32be(tags.length), ...table, ...data, ascii(FAKE_OWNER));
  const view = new DataView(out.buffer);
  view.setUint32(0, out.length);
  view.setUint32(8, 0x04300000); // version 4.3
  out.set(ascii("mntrRGB XYZ "), 12);
  out.set(ascii("acsp"), 36);
  // CMM, platform, manufacturer, model, creator: four characters each.
  for (const field of [4, 40, 48, 52, 80]) out.set(ascii("FAKE"), field);
  out.set(ascii("FAKEOWNER-ID-000"), 84); // profile ID
  out.set(ascii(FAKE_OWNER), 100); // reserved
  return out;
}

const GIF_HEAD = 13 + 3 * 4;

// Each plain picture with ICC_PROFILE() spliced in the way that type carries a profile.
export const WITH_ICC = {
  "image/jpeg": (icc = ICC_PROFILE()) => {
    const jpg = PLAIN_JPEG();
    const half = icc.length >> 1; // a profile can be split over several segments
    const part = (n: number, bytes: Uint8Array) =>
      jpegSegment(0xe2, join(ascii("ICC_PROFILE\0"), new Uint8Array([n, 2]), bytes));
    return join(jpg.subarray(0, 2), part(1, icc.subarray(0, half)), part(2, icc.subarray(half)), jpg.subarray(2));
  },
  "image/png": (icc = ICC_PROFILE()) => {
    const png = PLAIN_PNG();
    const iccp = join(ascii(`${FAKE_OWNER}\0\0`), new Uint8Array(deflateSync(icc)));
    return join(png.subarray(0, 33), pngChunk("iCCP", iccp), png.subarray(33));
  },
  "image/webp": (icc = ICC_PROFILE()) => {
    const vp8x = new Uint8Array([0x20, 0, 0, 0, 3, 0, 0, 1, 0, 0]); // flag 0x20: has a profile
    return riff(webpChunk("VP8X", vp8x), webpChunk("ICCP", icc), PLAIN_WEBP().subarray(12));
  },
  "image/gif": (icc = ICC_PROFILE()) => {
    const gif = PLAIN_GIF();
    const blocks: Uint8Array[] = [];
    for (let i = 0; i < icc.length; i += 255) {
      const block = icc.subarray(i, i + 255);
      blocks.push(new Uint8Array([block.length]), block);
    }
    return join(
      gif.subarray(0, GIF_HEAD),
      new Uint8Array([0x21, 0xff, 11]), ascii("ICCRGBG1012"), ...blocks, new Uint8Array([0]),
      gif.subarray(GIF_HEAD),
    );
  },
};

// The profile a picture built or cleaned from WITH_ICC carries, read back out of it, plus
// the PNG's profile name. Null when there is none.
export function readIcc(bytes: Uint8Array, type: keyof typeof WITH_ICC): { name: string; icc: Uint8Array } | null {
  const b = Buffer.from(bytes);
  const found = (icc: Uint8Array, name = "") => ({ name, icc: new Uint8Array(icc) });
  if (type === "image/jpeg") {
    const parts: Buffer[] = [];
    for (let at = 2; b[at + 1] !== 0xda; at += 2 + b.readUInt16BE(at + 2)) {
      if (b[at + 1] === 0xe2) parts.push(b.subarray(at + 18, at + 2 + b.readUInt16BE(at + 2)));
    }
    return parts.length ? found(Buffer.concat(parts)) : null;
  }
  if (type === "image/gif") {
    let at = b.indexOf("ICCRGBG1012") + 11;
    if (at < 11) return null;
    const parts: Buffer[] = [];
    for (; b[at]; at += b[at] + 1) parts.push(b.subarray(at + 1, at + 1 + b[at]));
    return found(Buffer.concat(parts));
  }
  const at = b.indexOf(type === "image/png" ? "iCCP" : "ICCP");
  if (at < 0) return null;
  if (type === "image/webp") return found(b.subarray(at + 8, at + 8 + b.readUInt32LE(at + 4)));
  const data = b.subarray(at + 4, at + 4 + b.readUInt32BE(at - 4));
  const nul = data.indexOf(0);
  return found(inflateSync(data.subarray(nul + 2)), data.subarray(0, nul).toString("latin1"));
}

// A profile holding exactly the tags given. An entry may claim its own offset and size, to
// overlap another tag or to reach past what its type needs.
export function iccOf(tags: { name: string; body?: Uint8Array; at?: number; size?: number }[]): Uint8Array<ArrayBuffer> {
  let at = 128 + 4 + 12 * tags.length;
  const table: Uint8Array[] = [];
  const data: Uint8Array[] = [];
  for (const tag of tags) {
    const body = tag.body ?? new Uint8Array(0);
    table.push(join(ascii(tag.name), u32be(tag.at ?? at), u32be(tag.size ?? body.length)));
    const padded = join(body, new Uint8Array((4 - (body.length % 4)) % 4));
    data.push(padded);
    at += padded.length;
  }
  const out = join(new Uint8Array(128), u32be(tags.length), ...table, ...data);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.length);
  view.setUint32(8, 0x04300000);
  out.set(ascii("mntrRGB XYZ "), 12);
  out.set(ascii("acsp"), 36);
  return out;
}
