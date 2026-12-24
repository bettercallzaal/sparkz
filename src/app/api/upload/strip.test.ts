import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SESSION_COOKIE, mintSession } from "@/lib/session";
import { setServiceClientForTests } from "@/lib/supabase/server";
import { fakeClient } from "@/lib/db/fake-client";
import { JPEG_WITH_GPS, PNG_WITH_GPS, WEBP_WITH_GPS, GIF_WITH_GPS, FAKE_SECRETS, WITH_ICC, readIcc, FAKE_OWNER, ICC_WHITE, iccOf } from "@/lib/image-fixtures";

// What /api/upload hands to public storage carries no photo metadata (ORD-2511).
const KEY = "test-only-session-secret-0123456789abcdef"; // throwaway, never a real secret
const OWNER = 424242;
const HEARTH = "11111111-1111-4111-8111-111111111111";

let stored: Uint8Array[];

beforeEach(() => {
  process.env.SPARKZ_SESSION_SECRET = KEY;
  delete process.env.SPARKZ_DB; // the Supabase storage path, modelled below
  stored = [];
  setServiceClientForTests({
    ...fakeClient({ hearths: [{ id: HEARTH, slug: "h", owner_fid: OWNER, owner_wallet: null }] }),
    storage: {
      from: () => ({
        upload: async (_key: string, body: Blob) => {
          stored.push(new Uint8Array(await body.arrayBuffer()));
          return { error: null };
        },
        getPublicUrl: (key: string) => ({ data: { publicUrl: `https://storage.example/${key}` } }),
      }),
    },
  });
});

function upload(bytes: Uint8Array<ArrayBuffer>, type: string) {
  const form = new FormData();
  form.set("hearth_id", HEARTH);
  form.set("file", new File([bytes], "photo", { type }));
  const h = new Headers({ origin: "https://trysparkz.com", "sec-fetch-site": "same-origin" });
  h.set("cookie", `${SESSION_COOKIE}=${mintSession(OWNER)}`);
  return new NextRequest("https://trysparkz.com/api/upload", { method: "POST", headers: h, body: form });
}

for (const [type, fixture] of [
  ["image/jpeg", JPEG_WITH_GPS],
  ["image/png", PNG_WITH_GPS],
  ["image/webp", WEBP_WITH_GPS],
  ["image/gif", GIF_WITH_GPS],
] as const) {
  test(`${type}: the stored picture has no GPS, time or device`, async () => {
    const { POST } = await import("./route");
    const before = Buffer.from(fixture()).toString("latin1");
    assert.ok(FAKE_SECRETS.some((s) => before.includes(s)), "the fixture carries metadata");

    assert.equal((await POST(upload(fixture(), type))).status, 201);
    assert.equal(stored.length, 1);
    const after = Buffer.from(stored[0]).toString("latin1");
    for (const secret of FAKE_SECRETS) assert.ok(!after.includes(secret), `${secret} was stored`);
  });
}

for (const type of ["image/jpeg", "image/png", "image/webp", "image/gif"] as const) {
  test(`${type}: the stored colour profile names nobody`, async () => {
    const { POST } = await import("./route");
    const seen = (bytes: Uint8Array) => {
      const { name, icc } = readIcc(bytes, type)!;
      // Text in a profile is ASCII or UTF-16, so drop the zero bytes before looking.
      return (name + Buffer.from(icc).toString("latin1")).replaceAll("\0", "");
    };
    assert.ok(seen(WITH_ICC[type]()).includes(FAKE_OWNER), "the fixture names somebody");

    assert.equal((await POST(upload(WITH_ICC[type](), type))).status, 201);
    assert.ok(!seen(stored[0]).includes("FAKE"), "the name was stored");
  });
}

test("a file that cannot be read through is refused and nothing is stored", async () => {
  const { POST } = await import("./route");
  const cut = JPEG_WITH_GPS().slice(0, 40);
  assert.equal((await POST(upload(cut, "image/jpeg"))).status, 400);
  assert.equal(stored.length, 0);
});

for (const type of ["image/jpeg", "image/png", "image/webp", "image/gif"] as const) {
  test(`${type}: text after a colour tag's value is not stored`, async () => {
    const { POST } = await import("./route");
    const long = new Uint8Array(Buffer.concat([ICC_WHITE, Buffer.from(FAKE_OWNER)]));
    const profile = iccOf([{ name: "wtpt", body: long }]);
    assert.equal((await POST(upload(WITH_ICC[type](profile), type))).status, 201);
    const { icc } = readIcc(stored[0], type)!;
    assert.ok(!Buffer.from(icc).includes("FAKE"), "the name was stored");
    assert.ok(Buffer.from(icc).includes(Buffer.from(ICC_WHITE)));
  });
}
