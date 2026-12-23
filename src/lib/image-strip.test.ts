import { test } from "node:test";
import assert from "node:assert/strict";
import { stripMetadata } from "@/lib/image-strip";
import { sniffImage } from "@/lib/image-sniff";
import {
  FAKE_SECRETS, JPEG_WITH_GPS, PNG_WITH_GPS, WEBP_WITH_GPS, GIF_WITH_GPS,
  PLAIN_JPEG, PLAIN_PNG, PLAIN_WEBP, PLAIN_GIF,
  fakeExif, jpegSegment, webpChunk, riff,
  WITH_ICC, ICC_PROFILE, ICC_WHITE, readIcc,
} from "@/lib/image-fixtures";

const latin1 = (b: Uint8Array) => Buffer.from(b).toString("latin1");
const clean = (b: Uint8Array) => FAKE_SECRETS.every((s) => !latin1(b).includes(s));
// The whole EXIF block the stripper writes: one IFD entry, Orientation (0x0112).
const onlyOrientation = (o: number) =>
  Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]).toString("latin1");

const CASES = [
  ["image/jpeg", PLAIN_JPEG, JPEG_WITH_GPS],
  ["image/png", PLAIN_PNG, PNG_WITH_GPS],
  ["image/webp", PLAIN_WEBP, WEBP_WITH_GPS],
  ["image/gif", PLAIN_GIF, GIF_WITH_GPS],
] as const;

for (const [type, plain, tagged] of CASES) {
  test(`${type}: metadata goes, the type stays and the file does not grow`, () => {
    const out = stripMetadata(tagged(), type)!;
    assert.ok(clean(out));
    assert.equal(sniffImage(out), type);
    assert.ok(out.length < tagged().length);
    assert.deepEqual(stripMetadata(out, type), out);
  });

  test(`${type}: a picture with nothing to remove keeps its image data`, () => {
    const out = stripMetadata(plain(), type)!;
    // These carry no metadata, so the bytes come back as they were.
    assert.deepEqual(out, plain());
  });

  test(`${type}: a file cut short is refused`, () => {
    assert.equal(stripMetadata(plain().slice(0, plain().length - 6), type), null);
  });
}

for (const [type, , tagged] of CASES.slice(0, 3)) {
  test(`${type}: orientation is kept, and nothing else from EXIF`, () => {
    const out = latin1(stripMetadata((tagged as (o: number) => Uint8Array)(8), type as "image/jpeg")!);
    assert.ok(out.includes(onlyOrientation(8)));
  });

  test(`${type}: an upright picture gets no EXIF block`, () => {
    const out = latin1(stripMetadata((tagged as (o: number) => Uint8Array)(1), type as "image/jpeg")!);
    assert.ok(!out.includes("MM\0*"));
  });
}

test("image/jpeg: the colour profile stays; other APP data goes", () => {
  const jpg = PLAIN_JPEG();
  const icc = jpegSegment(0xe2, new Uint8Array(Buffer.concat([Buffer.from("ICC_PROFILE\0\x01\x01", "latin1"), ICC_PROFILE()])));
  const mpf = jpegSegment(0xe2, new Uint8Array(Buffer.from(`MPF\0${FAKE_SECRETS[0]}`, "latin1")));
  const out = latin1(stripMetadata(new Uint8Array(Buffer.concat([jpg.subarray(0, 2), icc, mpf, jpg.subarray(2)])), "image/jpeg")!);
  assert.ok(out.includes("ICC_PROFILE"));
  assert.ok(!out.includes(FAKE_SECRETS[0]));
});

test("image/png: a kept chunk stays when a text chunk next to it goes", () => {
  const png = PNG_WITH_GPS(1);
  const out = latin1(stripMetadata(png, "image/png")!);
  for (const name of ["IHDR", "IDAT", "IEND"]) assert.ok(out.includes(name));
  for (const name of ["tEXt", "iTXt", "eXIf"]) assert.ok(!out.includes(name));
});

test("image/webp: metadata inside an animation frame goes too", () => {
  const frame = new Uint8Array(Buffer.concat([
    new Uint8Array(16),
    PLAIN_WEBP().subarray(12),
    webpChunk("XMP ", new Uint8Array(Buffer.from(FAKE_SECRETS[0], "latin1"))),
    webpChunk("EXIF", fakeExif()),
  ]));
  const animated = riff(webpChunk("VP8X", new Uint8Array([0x02, 0, 0, 0, 3, 0, 0, 1, 0, 0])), webpChunk("ANIM", new Uint8Array(6)), webpChunk("ANMF", frame));
  const out = stripMetadata(animated, "image/webp")!;
  assert.ok(clean(out));
  assert.ok(latin1(out).includes("ANMF") && latin1(out).includes("VP8 "));
});

test("image/gif: the loop extension stays", () => {
  assert.ok(latin1(stripMetadata(GIF_WITH_GPS(), "image/gif")!).includes("NETSCAPE2.0"));
});

for (const type of ["image/jpeg", "image/png", "image/webp", "image/gif"] as const) {
  test(`${type}: the profile is rewritten with its colour tag intact, once`, () => {
    const out = stripMetadata(WITH_ICC[type](), type)!;
    const { name, icc } = readIcc(out, type)!;
    assert.equal(name, type === "image/png" ? "icc" : "");
    assert.equal(sniffImage(out), type);
    assert.ok(Buffer.from(icc).includes(Buffer.from(ICC_WHITE)));
    assert.equal(Buffer.from(icc).readUInt32BE(0), icc.length);
    assert.deepEqual(stripMetadata(out, type), out);
  });

  test(`${type}: a profile that cannot be read is dropped`, () => {
    const junk = new Uint8Array(Buffer.from(`${FAKE_SECRETS[0]} not a profile`, "latin1"));
    const out = stripMetadata(WITH_ICC[type](junk), type)!;
    assert.equal(readIcc(out, type), null);
    assert.ok(clean(out));
    // WebP also says in its header whether a profile follows.
    if (type === "image/webp") assert.equal(out[20] & 0x20, 0);
  });
}
