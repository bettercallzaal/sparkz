// Rewrites an ICC colour profile so it names nobody (ORD-2511): a profile has a free-text
// description, copyright, device maker and model, a creator and a date, and a custom one can
// name a person or a studio. The colour tags are copied byte for byte, so the picture looks
// the same; dropping the profile would shift the colours of a wide-gamut or CMYK picture.
// The rewrite starts from an empty file: what is not copied here is gone. Returns null when
// the profile cannot be read through; the caller then drops it.

// The tags a decoder turns into colour. Everything else is text about the profile.
const COLOR_TAGS = new Set(
  "rXYZ gXYZ bXYZ rTRC gTRC bTRC kTRC wtpt bkpt chad chrm lumi cicp gamt A2B0 A2B1 A2B2 B2A0 B2A1 B2A2 D2B0 D2B1 D2B2 D2B3 B2D0 B2D1 B2D2 B2D3".split(" "),
);
// The data types those tags come in. A colour tag holding text is dropped.
const COLOR_TYPES = new Set(["XYZ ", "curv", "para", "sf32", "chrm", "cicp", "mft1", "mft2", "mAB ", "mBA ", "mpet"]);

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const text = (b: Uint8Array, at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));

// The description and copyright every profile must have, saying only "icc".
function label(tag: "desc" | "cprt", version: number): Uint8Array {
  if (version >= 4) {
    // 'mluc', one record, en-US, 6 bytes of UTF-16BE at offset 28.
    const b = new Uint8Array(34);
    const view = new DataView(b.buffer);
    b.set(ascii("mluc"));
    view.setUint32(8, 1);
    view.setUint32(12, 12);
    b.set(ascii("enUS"), 16);
    view.setUint32(20, 6);
    view.setUint32(24, 28);
    b.set(ascii("\0i\0c\0c"), 28);
    return b;
  }
  if (tag === "cprt") return ascii("text\0\0\0\0icc\0");
  // Version 2 'desc': the ASCII text, then empty Unicode and Macintosh versions of it.
  const b = new Uint8Array(94);
  b.set(ascii("desc\0\0\0\0\0\0\0\x04icc\0"));
  return b;
}

export function cleanIcc(profile: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (profile.length < 132 || text(profile, 36, 4) !== "acsp") return null;
  const view = new DataView(profile.buffer, profile.byteOffset, profile.byteLength);
  const count = view.getUint32(128);
  if (132 + count * 12 > profile.length) return null;
  const version = profile[8];

  const tags: [string, Uint8Array][] = [
    ["desc", label("desc", version)],
    ["cprt", label("cprt", version)],
  ];
  const seen = new Set<string>();
  for (let i = 0; i < count; i++) {
    const entry = 132 + i * 12;
    const name = text(profile, entry, 4);
    const at = view.getUint32(entry + 4);
    const size = view.getUint32(entry + 8);
    if (at + size > profile.length) return null;
    if (!COLOR_TAGS.has(name) || seen.has(name) || size < 8 || !COLOR_TYPES.has(text(profile, at, 4))) continue;
    seen.add(name);
    tags.push([name, profile.subarray(at, at + size)]);
  }

  // Tags often share one block (the three curves of sRGB); keep them sharing it.
  const placed = new Map<string, number>();
  const blocks: [number, Uint8Array][] = [];
  let end = 132 + tags.length * 12;
  const offsets = tags.map(([, data]) => {
    const key = data.join();
    let at = placed.get(key);
    if (at === undefined) {
      at = end;
      placed.set(key, at);
      blocks.push([at, data]);
      end += Math.ceil(data.length / 4) * 4;
    }
    return at;
  });

  const out = new Uint8Array(end);
  const write = new DataView(out.buffer);
  write.setUint32(0, end);
  out.set(profile.subarray(8, 10), 8); // version
  out.set(profile.subarray(12, 24), 12); // class, colour space, connection space
  out.set(ascii("acsp"), 36);
  out.set(profile.subarray(64, 68), 64); // rendering intent
  write.setUint32(68, 0xf6d6); // the connection space illuminant, always D50
  write.setUint32(72, 0x10000);
  write.setUint32(76, 0xd32d);
  // CMM, date, platform, flags, maker, model, attributes, creator and ID stay zero.
  write.setUint32(128, tags.length);
  tags.forEach(([name, data], i) => {
    out.set(ascii(name), 132 + i * 12);
    write.setUint32(136 + i * 12, offsets[i]);
    write.setUint32(140 + i * 12, data.length);
  });
  for (const [at, data] of blocks) out.set(data, at);
  return out;
}
