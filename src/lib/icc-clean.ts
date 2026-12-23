// Rewrites an ICC colour profile so it names nobody (ORD-2511): a profile has a free-text
// description, copyright, device maker and model, a creator and a date, and a custom one can
// name a person or a studio. The colour values are copied byte for byte, so the picture looks
// the same, and each tag is cut to the length its type needs, so nothing rides along; dropping the profile would shift the colours of a wide-gamut or CMYK picture.
// The rewrite starts from an empty file: what is not copied here is gone. Returns null when
// the profile cannot be read through; the caller then drops it.

// The tags a decoder turns into colour. Everything else is text about the profile.
const COLOR_TAGS = new Set(
  "rXYZ gXYZ bXYZ rTRC gTRC bTRC kTRC wtpt bkpt chad chrm lumi cicp gamt A2B0 A2B1 A2B2 B2A0 B2A1 B2A2".split(" "),
);
// The data types those tags come in. A colour tag holding text is dropped. So are the D2B and
// B2D tags: their 'mpet' type is not cut to size here, and the A2B and B2A tags stand in.
const COLOR_TYPES = new Set(["XYZ ", "curv", "para", "sf32", "chrm", "cicp", "mft1", "mft2", "mAB ", "mBA "]);

// The only values the header fields we copy may hold; anything else could be someone's text.
const VERSIONS = new Set([2, 4]);
const CLASSES = new Set(["scnr", "mntr", "prtr", "link", "spac", "abst", "nmcl"]);
const SPACES = new Set([
  ..."XYZ |Lab |Luv |YCbr|Yxy |RGB |GRAY|HSV |HLS |CMYK|CMY ".split("|"),
  ..."23456789ABCDEF".split("").map((n) => `${n}CLR`),
]);
const PCS = new Set(["XYZ ", "Lab "]);
// The channels a lookup table may take in or give out.
const channels = (n: number) => n >= 1 && n <= 15;

// Real press profiles run to about 3 MB.
const MAX_BYTES = 4 * 1024 * 1024;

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

const pad4 = (n: number) => Math.ceil(n / 4) * 4;
// The parameters of each 'para' curve function.
const PARA_PARAMS = [1, 3, 4, 5, 7];

// A tag cut to the length its type needs, with the bytes nothing reads set to zero. Null when
// the tag is too short for its own type, or its layout makes no sense.
function fit(tag: Uint8Array): Uint8Array | null {
  const view = new DataView(tag.buffer, tag.byteOffset, tag.byteLength);
  const type = text(tag, 0, 4);
  if (type === "mAB " || type === "mBA ") return fitStages(tag, view, type);

  let length: number;
  let unused: [number, number] = [0, 0];
  if (type === "XYZ ") length = 20;
  else if (type === "sf32") length = 44; // a 3x3 matrix
  else if (type === "cicp") length = 12;
  else if (type === "curv" && tag.length >= 12) length = 12 + 2 * view.getUint32(8);
  else if (type === "chrm" && tag.length >= 12) length = 12 + 8 * view.getUint16(8);
  else if (type === "para" && tag.length >= 12) {
    const params = PARA_PARAMS[view.getUint16(8)];
    if (params === undefined) return null;
    length = 12 + 4 * params;
    unused = [10, 12];
  } else if ((type === "mft1" && tag.length >= 48) || (type === "mft2" && tag.length >= 52)) {
    const [inputs, outputs, grid] = [tag[8], tag[9], tag[10]];
    if (!channels(inputs) || !channels(outputs)) return null;
    const clut = grid ** inputs * outputs;
    length =
      type === "mft1"
        ? 48 + 256 * inputs + clut + 256 * outputs
        : 52 + 2 * (view.getUint16(48) * inputs + clut + view.getUint16(50) * outputs);
    unused = [11, 12];
  } else return null;

  if (length > tag.length) return null;
  const out = tag.slice(0, length);
  out.fill(0, 4, 8); // reserved in every type
  out.fill(0, ...unused);
  return out;
}

// 'mAB ' and 'mBA ' point at their stages by offset, so there can be gaps. Only the bytes a
// stage uses are copied, each to where it was.
function fitStages(tag: Uint8Array, view: DataView, type: string): Uint8Array | null {
  if (tag.length < 32) return null;
  const inputs = tag[8];
  const outputs = tag[9];
  if (!channels(inputs) || !channels(outputs)) return null;
  const [b, matrix, m, clut, a] = [12, 16, 20, 24, 28].map((at) => view.getUint32(at));
  if ([b, matrix, m, clut, a].some((at) => at !== 0 && (at < 32 || at >= tag.length))) return null;
  const keep: [number, Uint8Array][] = [];
  const copy = (at: number, len: number) => {
    if (at + len > tag.length) return false;
    keep.push([at, tag.subarray(at, at + len)]);
    return true;
  };

  // A set of curves, one per channel, each starting on a 4 byte boundary.
  const curves = (at: number, count: number) => {
    for (let i = 0; at && i < count; i++) {
      const name = text(tag, at, 4);
      const curve = name === "curv" || name === "para" ? fit(tag.subarray(at)) : null;
      if (!curve) return false;
      keep.push([at, curve]);
      at += pad4(curve.length);
    }
    return true;
  };
  const [bCount, aCount] = type === "mAB " ? [outputs, inputs] : [inputs, outputs];
  const mCount = type === "mAB " ? outputs : inputs;
  if (!curves(b, bCount) || !curves(m, mCount) || !curves(a, aCount)) return null;
  if (matrix && !copy(matrix, 48)) return null;
  if (clut) {
    // 16 grid sizes (one used per input), the bytes per value, 3 unused, then the values.
    if (clut + 20 > tag.length) return null;
    const points = tag.subarray(clut, clut + inputs).reduce((n, size) => n * size, 1);
    const bytes = tag[clut + 16];
    if (bytes !== 1 && bytes !== 2) return null;
    if (!copy(clut, inputs) || !copy(clut + 16, 1) || !copy(clut + 20, points * outputs * bytes)) return null;
  }

  const out = new Uint8Array(keep.reduce((end, [at, part]) => Math.max(end, at + part.length), 32));
  out.set(tag.subarray(0, 4));
  out.set(tag.subarray(8, 10), 8);
  out.set(tag.subarray(12, 32), 12);
  for (const [at, part] of keep) out.set(part, at);
  return out;
}

export function cleanIcc(profile: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (profile.length < 132 || text(profile, 36, 4) !== "acsp") return null;
  const view = new DataView(profile.buffer, profile.byteOffset, profile.byteLength);
  const count = view.getUint32(128);
  if (132 + count * 12 > profile.length) return null;
  const version = profile[8];
  // The second byte is the minor version (0 to 4) and the bug fix number, which is not kept.
  if (!VERSIONS.has(version) || profile[9] >> 4 > 4) return null;
  if (!CLASSES.has(text(profile, 12, 4)) || !SPACES.has(text(profile, 16, 4))) return null;
  if (!PCS.has(text(profile, 20, 4)) || view.getUint32(64) > 3) return null;

  const tags: [string, Uint8Array][] = [
    ["desc", label("desc", version)],
    ["cprt", label("cprt", version)],
  ];
  const seen = new Set<string>();
  const fitted = new Map<string, Uint8Array>(); // by "offset size", for tags that share one
  const ranges: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const entry = 132 + i * 12;
    const name = text(profile, entry, 4);
    const at = view.getUint32(entry + 4);
    const size = view.getUint32(entry + 8);
    if (at + size > profile.length) return null;
    if (!COLOR_TAGS.has(name) || seen.has(name) || size < 8 || !COLOR_TYPES.has(text(profile, at, 4))) continue;
    seen.add(name);
    const range = `${at} ${size}`;
    let data = fitted.get(range);
    if (!data) {
      const cut = size <= MAX_BYTES ? fit(profile.subarray(at, at + size)) : null;
      if (!cut) return null;
      data = cut;
      fitted.set(range, data);
      ranges.push([at, at + size]);
    }
    tags.push([name, data]);
  }
  // Tags may share a block exactly. Partly overlapping ones would each be copied in full.
  ranges.sort((x, y) => x[0] - y[0]);
  if (ranges.some(([at], i) => i > 0 && at < ranges[i - 1][1])) return null;

  // Tags often share one block (the three curves of sRGB); keep them sharing it.
  const placed = new Map<string, number>();
  const blocks: [number, Uint8Array][] = [];
  let end = 132 + tags.length * 12;
  const offsets = tags.map(([, data]) => {
    const key = Buffer.from(data).toString("latin1");
    let at = placed.get(key);
    if (at === undefined) {
      at = end;
      placed.set(key, at);
      blocks.push([at, data]);
      end += pad4(data.length);
    }
    return at;
  });

  if (end > MAX_BYTES) return null;
  const out = new Uint8Array(end);
  const write = new DataView(out.buffer);
  write.setUint32(0, end);
  out[8] = version;
  out[9] = profile[9] & 0xf0;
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
