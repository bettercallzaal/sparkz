import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanIcc } from "@/lib/icc-clean";
import { stripMetadata } from "@/lib/image-strip";
import { FAKE_OWNER, ICC_WHITE, PLAIN_GIF, PLAIN_PNG, WITH_ICC, iccOf, pngChunk } from "@/lib/image-fixtures";

const join = (...parts: ArrayLike<number>[]) => new Uint8Array(Buffer.concat(parts.map((p) => Buffer.from(p))));
const ascii = (s: string) => Buffer.from(s, "latin1");
const u16 = (...n: number[]) => join(...n.map((v) => [v >> 8, v & 0xff]));
const u32 = (...n: number[]) => join(...n.map((v) => u16(v >>> 16, v & 0xffff)));
const zeros = (n: number) => new Uint8Array(n);
const head = (type: string, reserved = zeros(4)) => join(ascii(type), reserved);
const MARK = ascii("FAKE");

// The bytes a cleaned profile holds for one tag.
function tagOf(icc: Uint8Array, name: string): Uint8Array | null {
  const b = Buffer.from(icc);
  for (let i = 0; i < b.readUInt32BE(128); i++) {
    const e = 132 + i * 12;
    if (b.toString("latin1", e, e + 4) === name) {
      return new Uint8Array(b.subarray(b.readUInt32BE(e + 4), b.readUInt32BE(e + 4) + b.readUInt32BE(e + 8)));
    }
  }
  return null;
}

// An identity 'curv' and a gamma 1 'para', with their reserved bytes as given.
const curv = (r = zeros(4)) => join(head("curv", r), u32(0));
const para = (r = zeros(4), r2 = zeros(2)) => join(head("para", r), u16(0), r2, u32(0x10000));
const chrm = (r = zeros(4)) => join(head("chrm", r), u16(1, 0), u32(1, 2));
const cicp = (r = zeros(4)) => join(head("cicp", r), [1, 13, 0, 1]);
const sf32 = (r = zeros(4)) => join(head("sf32", r), u32(1, 0, 0, 0, 1, 0, 0, 0, 1));
const xyz = (r = zeros(4)) => join(head("XYZ ", r), u32(1, 2, 3));
// 1 channel in and out, a 2 point grid; `pad` is the unused byte.
const mft1 = (r = zeros(4), pad = 0) => join(head("mft1", r), [1, 1, 2, pad], zeros(36), zeros(256 + 2 + 256));
const mft2 = (r = zeros(4), pad = 0) => join(head("mft2", r), [1, 1, 2, pad], zeros(36), u16(2, 2), zeros(12));

for (const [name, tag, make] of [
  ["XYZ", "wtpt", xyz],
  ["curv", "kTRC", curv],
  ["para", "kTRC", para],
  ["chrm", "chrm", chrm],
  ["cicp", "cicp", cicp],
  ["sf32", "chad", sf32],
  ["mft1", "A2B0", mft1],
  ["mft2", "A2B0", mft2],
] as const) {
  test(`${name}: the tag is cut to its value and its reserved bytes are zeroed`, () => {
    const dirty = join(make(MARK as never), ascii(FAKE_OWNER));
    const out = cleanIcc(iccOf([{ name: tag, body: dirty }]))!;
    assert.deepEqual(tagOf(out, tag), make());
    assert.ok(!Buffer.from(out).includes("FAKE"));
  });

  test(`${name}: a tag shorter than its value refuses the profile`, () => {
    const good = make();
    assert.equal(cleanIcc(iccOf([{ name: tag, body: good.subarray(0, good.length - 1) }])), null);
  });
}

test("para and mft: the unused bytes inside the tag are zeroed", () => {
  for (const [tag, dirty, clean] of [
    ["kTRC", para(zeros(4), MARK.subarray(0, 2) as never), para()],
    ["A2B0", mft1(zeros(4), 70), mft1()],
    ["A2B0", mft2(zeros(4), 70), mft2()],
  ] as const) {
    assert.deepEqual(tagOf(cleanIcc(iccOf([{ name: tag, body: dirty }]))!, tag), clean);
  }
});

// A one channel 'mAB ' with a B curve, a CLUT and an A curve; `fill` goes in every byte
// that no element uses.
function mab(fill: number) {
  const gap = (n: number) => new Uint8Array(n).fill(fill);
  const b = 40; // 32 bytes of header, then an 8 byte gap
  const clut = b + 12 + 8;
  const a = clut + 24 + 8;
  return join(
    ascii("mAB "), gap(4), [1, 1], gap(2), u32(b, 0, 0, clut, a), gap(8),
    curv(gap(4) as never), gap(8),
    [2], gap(15), [1], gap(3), [0, 255], gap(2), gap(8),
    curv(gap(4) as never),
  );
}

test("mAB: gaps between elements, unused bytes and the tail are zeroed", () => {
  const out = cleanIcc(iccOf([{ name: "A2B0", body: join(mab(0x46), ascii(FAKE_OWNER)) }]))!;
  assert.deepEqual(tagOf(out, "A2B0"), mab(0));
});

test("mpet tags cannot be cut to size, so they are not copied", () => {
  const out = cleanIcc(iccOf([{ name: "D2B0", body: join(head("mpet"), ascii(FAKE_OWNER)) }, { name: "wtpt", body: ICC_WHITE }]))!;
  assert.equal(tagOf(out, "D2B0"), null);
  assert.ok(!Buffer.from(out).includes(FAKE_OWNER));
});

test("tags that share one block are kept, sharing it", () => {
  const at = 132 + 2 * 12;
  const one = cleanIcc(iccOf([{ name: "rTRC", body: curv() }, { name: "gTRC", at, size: 12 }]))!;
  assert.deepEqual(tagOf(one, "rTRC"), curv());
  assert.deepEqual(tagOf(one, "gTRC"), curv());
});

test("tags that partly overlap refuse the profile", () => {
  const at = 132 + 2 * 12;
  const body = join(head("curv"), u32(4), zeros(8));
  assert.equal(cleanIcc(iccOf([{ name: "rTRC", body }, { name: "gTRC", at, size: 12 }])), null);
});

const table = (entries: number) => join(head("curv"), u32(entries), zeros(entries * 2));

test("a tag over the size limit refuses the profile", () => {
  assert.ok(cleanIcc(iccOf([{ name: "kTRC", body: table(2_100_000) }])) === null);
});

test("tags that together pass the size limit refuse the profile", () => {
  const big = () => table(750_000); // 1.5 MB each
  const [r, g, b] = [big(), big(), big()];
  r[12] = 1;
  g[12] = 2;
  b[12] = 3;
  assert.ok(cleanIcc(iccOf([{ name: "rTRC", body: r }, { name: "gTRC", body: g }, { name: "bTRC", body: b }])) === null);
  assert.ok(cleanIcc(iccOf([{ name: "rTRC", body: r }, { name: "gTRC", body: g }])));
});

test("image/png: only the first profile is kept", () => {
  const one = WITH_ICC["image/png"]();
  const size = one.length - PLAIN_PNG().length;
  const profile = one.subarray(33, 33 + size);
  const out = stripMetadata(join(one.subarray(0, 33), profile, profile, one.subarray(33)), "image/png")!;
  assert.equal(Buffer.from(out).toString("latin1").split("iCCP").length, 2);
  const bad = pngChunk("iCCP", ascii("x\0\0junk"));
  const late = stripMetadata(join(one.subarray(0, 33), bad, one.subarray(33)), "image/png")!;
  assert.ok(!Buffer.from(late).includes("iCCP"));
});

test("image/gif: only the first profile is kept", () => {
  const one = WITH_ICC["image/gif"]();
  const start = 13 + 3 * 4;
  const profile = one.subarray(start, start + one.length - PLAIN_GIF().length);
  const out = stripMetadata(join(one.subarray(0, start), profile, one.subarray(start)), "image/gif")!;
  assert.equal(Buffer.from(out).toString("latin1").split("ICCRGBG1012").length, 2);
});

// A profile with `bytes` written over its header.
function withHeader(at: number, bytes: ArrayLike<number>) {
  const icc = iccOf([{ name: "wtpt", body: ICC_WHITE }]);
  icc.set(bytes, at);
  return icc;
}

for (const [field, at, bytes] of [
  ["major version", 8, [0x46]],
  ["minor version", 9, [0x50]],
  ["class", 12, ascii("FAKE")],
  ["colour space", 16, ascii("FAKE")],
  ["connection space", 20, ascii("FAKE")],
  ["rendering intent", 64, MARK],
  ["rendering intent 4", 64, u32(4)],
] as const) {
  test(`header: an unknown ${field} refuses the profile`, () => {
    assert.equal(cleanIcc(withHeader(at, bytes)), null);
  });
}

test("header: the bug fix number of the version is zeroed", () => {
  assert.equal(cleanIcc(withHeader(9, [0x46]))![9], 0x40);
});

test("header: the known values are kept as they were", () => {
  for (const [at, bytes] of [
    [8, [2, 0x10]],
    [8, [4, 0x40]],
    [12, ascii("scnr")],
    [12, ascii("prtr")],
    [12, ascii("spac")],
    [16, ascii("GRAY")],
    [16, ascii("CMYK")],
    [20, ascii("Lab ")],
    [64, u32(3)],
  ] as const) {
    const out = cleanIcc(withHeader(at, bytes))!;
    assert.deepEqual([...out.subarray(at, at + bytes.length)], [...bytes]);
  }
});

// A 'mAB ' or 'mBA ' holding only a table, two points per input.
function table8(type: string, inputs: number, outputs: number, bytes: number) {
  const size = inputs <= 15 ? 2 ** inputs * outputs * bytes : 0;
  const grid = zeros(16).fill(2, 0, inputs);
  return join(head(type), [inputs, outputs, 0, 0], u32(0, 0, 0, 32, 0), grid, [bytes, 0, 0, 0], zeros(size), ascii(FAKE_OWNER));
}

for (const type of ["mAB ", "mBA "]) {
  test(`${type}: channel counts outside 1 to 15 and odd value sizes refuse the profile`, () => {
    for (const [inputs, outputs, bytes] of [[0, 3, 1], [3, 0, 1], [16, 3, 1], [3, 16, 1], [1, 1, 0], [1, 1, 3]]) {
      const icc = iccOf([{ name: "A2B0", body: table8(type, inputs, outputs, bytes) }]);
      assert.equal(cleanIcc(icc), null, `${inputs} in, ${outputs} out, ${bytes} bytes`);
    }
    for (const bytes of [1, 2]) {
      assert.ok(cleanIcc(iccOf([{ name: "A2B0", body: table8(type, 3, 3, bytes) }])));
    }
  });
}

test("mft: channel counts outside 1 to 15 refuse the profile", () => {
  for (const [inputs, outputs] of [[0, 1], [1, 0], [16, 1], [1, 16]]) {
    for (const tag of [mft1(), mft2()]) {
      const body = join(tag.subarray(0, 8), [inputs, outputs, 1], tag.subarray(11), zeros(8192));
      assert.equal(cleanIcc(iccOf([{ name: "A2B0", body }])), null, `${inputs} in, ${outputs} out`);
    }
  }
});
