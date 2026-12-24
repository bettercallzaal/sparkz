import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { clientIpHash } from "./rate-limit";

test("a caller cannot change the rate-limit bucket with X-Forwarded-For", () => {
  const trustedHeaders = { "x-vercel-forwarded-for": "203.0.113.10" };
  const original = new NextRequest("https://trysparkz.com", {
    headers: { ...trustedHeaders, "x-forwarded-for": "203.0.113.10" },
  });
  const spoofed = new NextRequest("https://trysparkz.com", {
    headers: { ...trustedHeaders, "x-forwarded-for": "198.51.100.99" },
  });

  assert.equal(clientIpHash(spoofed), clientIpHash(original));
});

test("the rate-limit salt comes from the server env and hashes salt:ip", () => {
  const before = process.env.RATE_LIMIT_SALT;
  const req = new NextRequest("https://trysparkz.com", {
    headers: { "x-vercel-forwarded-for": "203.0.113.10" },
  });

  try {
    process.env.RATE_LIMIT_SALT = "test-rate-limit-salt";
    const configured = clientIpHash(req);
    const expected = createHash("sha256")
      .update("test-rate-limit-salt:203.0.113.10")
      .digest("hex")
      .slice(0, 32);
    assert.equal(configured, expected);
    process.env.RATE_LIMIT_SALT = "another-test-rate-limit-salt";
    assert.notEqual(clientIpHash(req), configured);
  } finally {
    if (before === undefined) delete process.env.RATE_LIMIT_SALT;
    else process.env.RATE_LIMIT_SALT = before;
  }
});

test("a missing or empty RATE_LIMIT_SALT fails closed, naming the variable and never a value", () => {
  const before = process.env.RATE_LIMIT_SALT;
  const req = new NextRequest("https://trysparkz.com", {
    headers: { "x-vercel-forwarded-for": "203.0.113.10" },
  });

  try {
    delete process.env.RATE_LIMIT_SALT;
    assert.throws(() => clientIpHash(req), /RATE_LIMIT_SALT/);
    process.env.RATE_LIMIT_SALT = "";
    assert.throws(() => clientIpHash(req), /RATE_LIMIT_SALT/);
  } finally {
    if (before === undefined) delete process.env.RATE_LIMIT_SALT;
    else process.env.RATE_LIMIT_SALT = before;
  }
});
