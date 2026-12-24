import { test } from "node:test";
import assert from "node:assert/strict";
import { providerFor } from "./providers";
import { EmbedError, isPrivateAddress, readMeta, resolveMedia, type FetchLike, type LookupLike } from "./resolve";

// No network: every fetch and DNS answer below is recorded in the test.
const publicDns: LookupLike = async () => [{ address: "93.184.216.34", family: 4 }];
function fakeFetch(routes: Record<string, { status?: number; type?: string; body: string }>, seen: string[] = []): FetchLike {
  return async (url) => {
    seen.push(url);
    const key = Object.keys(routes).find((k) => url.startsWith(k));
    if (!key) return new Response("not found", { status: 404 });
    const r = routes[key];
    return new Response(r.body, { status: r.status ?? 200, headers: { "content-type": r.type ?? "application/json" } });
  };
}

test("each allowlisted provider builds its own player URL", async () => {
  const cases: [string, string][] = [
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"],
    ["https://www.youtube.com/shorts/abcDEF12345", "https://www.youtube-nocookie.com/embed/abcDEF12345"],
    ["https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC", "https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC"],
    ["https://open.spotify.com/intl-de/album/1DFixLWuPkv3KT3TnV35m3", "https://open.spotify.com/embed/album/1DFixLWuPkv3KT3TnV35m3"],
    ["https://soundcloud.com/artist/track-name", "https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fartist%2Ftrack-name&visual=true"],
    ["https://vimeo.com/76979871", "https://player.vimeo.com/video/76979871"],
    ["https://www.mixcloud.com/someone/a-mix/", "https://www.mixcloud.com/widget/iframe/?feed=%2Fsomeone%2Fa-mix%2F"],
    ["https://music.apple.com/us/album/x/1440857781", "https://embed.music.apple.com/us/album/x/1440857781"],
    ["https://www.tiktok.com/@someone/video/7123456789012345678", "https://www.tiktok.com/player/v1/7123456789012345678"],
    ["https://dj.thezao.com/lobby/wwa", "https://dj.thezao.com/lobby/wwa"],
  ];
  for (const [url, want] of cases) {
    const snap = await resolveMedia(url, { fetchFn: fakeFetch({}), lookupFn: publicDns });
    assert.equal(snap.kind, "player", url);
    assert.equal(snap.embedUrl, want, url);
  }
});

test("hosts match exactly: a provider name in the path or a lookalike host is not that provider", () => {
  for (const u of ["https://evil.com/?spotify.com", "https://open.spotify.com.evil.com/track/x", "https://notyoutube.com/watch?v=dQw4w9WgXcQ", "http://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC", "https://user:pw@open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC"]) {
    assert.equal(providerFor(u), null, u);
  }
});

test("oEmbed fills title, author and art; Audius takes its player only from its own embed host", async () => {
  const fetchFn = fakeFetch({
    "https://audius.co/oembed": { body: JSON.stringify({ title: "Song", author_name: "Artist", thumbnail_url: "https://img.audius.co/a.jpg", html: '<iframe src="https://audius.co/embed/track/AbC12?flavor=card"></iframe>' }) },
  });
  const snap = await resolveMedia("https://audius.co/artist/song-123", { fetchFn, lookupFn: publicDns });
  assert.equal(snap.embedUrl, "https://audius.co/embed/track/AbC12?flavor=card");
  assert.equal(snap.title, "Song");
  assert.equal(snap.author, "Artist");

  const evil = fakeFetch({ "https://audius.co/oembed": { body: JSON.stringify({ title: "x", html: '<iframe src="https://evil.com/embed"></iframe>' }) } });
  const card = await resolveMedia("https://audius.co/artist/song-123", { fetchFn: evil, lookupFn: publicDns });
  assert.equal(card.kind, "card");
  assert.equal(card.embedUrl, null);
});

test("DJ ZAO plays only a listener lobby, never the mixer, admin or remote", () => {
  for (const u of ["https://dj.thezao.com/", "https://dj.thezao.com/admin", "https://dj.thezao.com/stream", "https://dj.thezao.com/lobby/", "https://dj.thezao.com/lobby/a/b", "https://dj.thezao.com/lobby/bad%20name"]) {
    const hit = providerFor(u);
    assert.ok(hit, u);
    assert.equal(hit!.provider.embed(hit!.url), null, u);
  }
  const ok = providerFor("https://dj.thezao.com/lobby/wwa");
  assert.equal(ok!.provider.embed(ok!.url), "https://dj.thezao.com/lobby/wwa");
});

test("a link off the allowlist becomes an Open Graph card", async () => {
  const html = '<html><head><title>Fallback</title><meta property="og:title" content="Drop 001 &amp; more"><meta property="og:image" content="https://site.example/c.png"><meta name="description" content="About it"></head></html>';
  const snap = await resolveMedia("https://site.example/post", { fetchFn: fakeFetch({ "https://site.example/post": { type: "text/html", body: html } }), lookupFn: publicDns });
  assert.equal(snap.kind, "card");
  assert.equal(snap.title, "Drop 001 & more");
  assert.equal(snap.image, "https://site.example/c.png");
  assert.equal(snap.description, "About it");
});

test("a host that resolves to a private address is refused before any fetch", async () => {
  const seen: string[] = [];
  for (const addr of ["127.0.0.1", "10.0.0.5", "192.168.1.1", "169.254.169.254", "172.16.0.1", "::1", "fd00::1", "::ffff:10.0.0.1"]) {
    await assert.rejects(
      resolveMedia("https://internal.example/x", { fetchFn: fakeFetch({}, seen), lookupFn: async () => [{ address: addr, family: addr.includes(":") ? 6 : 4 }] }),
      EmbedError,
      addr,
    );
  }
  assert.equal(seen.length, 0);
});

test("http, other ports and IP literals on private ranges are refused", async () => {
  for (const u of ["http://site.example/x", "https://site.example:8443/x", "https://127.0.0.1/x", "https://[::1]/x"]) {
    await assert.rejects(resolveMedia(u, { fetchFn: fakeFetch({}), lookupFn: publicDns }), EmbedError, u);
  }
});

test("a redirect is not followed: the link stays a bare card", async () => {
  const seen: string[] = [];
  const fetchFn: FetchLike = async (url) => {
    seen.push(url);
    return new Response(null, { status: 302, headers: { location: "http://127.0.0.1/admin" } });
  };
  const snap = await resolveMedia("https://short.example/abc", { fetchFn, lookupFn: publicDns });
  assert.equal(snap.kind, "card");
  assert.deepEqual(seen, ["https://short.example/abc"]);
});

test("the address classifier", () => {
  for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700::1111", "::ffff:8.8.8.8"]) assert.equal(isPrivateAddress(ip), false, ip);
  for (const ip of ["0.0.0.0", "100.64.0.1", "198.18.0.1", "224.0.0.1", "fe80::1", "fc00::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "not-an-ip"]) assert.equal(isPrivateAddress(ip), true, ip);
});

test("hexadecimal IPv4-mapped IPv6 private targets are refused", async () => {
  for (const addr of ["::ffff:7f00:1", "::ffff:a9fe:a9fe"]) {
    assert.equal(isPrivateAddress(addr), true, addr);
    await assert.rejects(
      resolveMedia("https://internal.example/x", {
        fetchFn: fakeFetch({}),
        lookupFn: async () => [{ address: addr, family: 6 }],
      }),
      EmbedError,
      addr,
    );
  }
});

test("NAT64 extracts the embedded IPv4 address", async () => {
  for (const addr of ["64:ff9b::7f00:1", "64:ff9b:1::7f00:1"]) {
    assert.equal(isPrivateAddress(addr), true, addr);
    await assert.rejects(resolveMedia("https://internal.example/x", {
      fetchFn: fakeFetch({}),
      lookupFn: async () => [{ address: addr, family: 6 }],
    }), EmbedError, addr);
  }
  assert.equal(isPrivateAddress("64:ff9b::808:808"), false);
});

test("6to4 extracts the embedded IPv4 address", async () => {
  const privateAddress = "2002:7f00:1::";
  assert.equal(isPrivateAddress(privateAddress), true, privateAddress);
  await assert.rejects(resolveMedia("https://internal.example/x", {
    fetchFn: fakeFetch({}),
    lookupFn: async () => [{ address: privateAddress, family: 6 }],
  }), EmbedError, privateAddress);
  assert.equal(isPrivateAddress("2002:808:808::"), false);
});

test("deprecated IPv4-compatible IPv6 extracts the embedded IPv4 address", async () => {
  const privateAddress = "::a9fe:a9fe";
  assert.equal(isPrivateAddress(privateAddress), true, privateAddress);
  await assert.rejects(resolveMedia("https://internal.example/x", {
    fetchFn: fakeFetch({}),
    lookupFn: async () => [{ address: privateAddress, family: 6 }],
  }), EmbedError, privateAddress);
});

test("the fetch is pinned to the checked address and retains the original host", async () => {
  const seen: { url: string; pin?: string; host?: string; servername?: string }[] = [];
  const fetchFn = (async (url: string, init: { signal: AbortSignal; redirect: "manual"; headers: Record<string, string>; pinnedAddress?: string; servername?: string }) => {
    seen.push({ url, pin: init.pinnedAddress, host: init.headers.host, servername: init.servername });
    return new Response("ok", { headers: { "content-type": "text/plain" } });
  }) as FetchLike;
  await resolveMedia("https://public.example/path", {
    fetchFn,
    lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
  });
  assert.deepEqual(seen, [{
    url: "https://public.example/path",
    pin: "93.184.216.34",
    host: "public.example",
    servername: "public.example",
  }]);
});

test("readMeta ignores non-https images", () => {
  assert.equal(readMeta('<meta property="og:image" content="http://x.example/a.png">').image, null);
});

test("a SONGCHAINN song link plays: the player page and the song page, on the new and the old address", () => {
  for (const [page, player] of [
    ["https://www.songchainn.xyz/embed/n3m3sis/block-is-hot", "https://www.songchainn.com/embed/n3m3sis/block-is-hot"],
    ["https://songchainn.xyz/embed/n3m3sis/block-is-hot", "https://www.songchainn.com/embed/n3m3sis/block-is-hot"],
    ["https://songchainn.com/n3m3sis/block-is-hot", "https://www.songchainn.com/embed/n3m3sis/block-is-hot"],
    ["https://songchainn.xyz/n3m3sis/block-is-hot", "https://www.songchainn.com/embed/n3m3sis/block-is-hot"],
  ]) {
    const hit = providerFor(page);
    assert.equal(hit?.provider.id, "songchainn", page);
    assert.equal(hit!.provider.embed(hit!.url), player, page);
  }
});

test("SONGCHAINN pages that are not one song never become a player", () => {
  for (const u of ["https://songchainn.xyz/", "https://songchainn.xyz/n3m3sis", "https://songchainn.xyz/feed/n3m3sis.json", "https://songchainn.xyz/admin/tokens", "https://songchainn.xyz/embed/n3m3sis", "https://songchainn.xyz/N3M3SIS/Block"]) {
    const hit = providerFor(u);
    assert.equal(hit ? hit.provider.embed(hit.url) : null, null, u);
  }
});

test("a saved songchainn.xyz link is read and stored on songchainn.com, never on the lapsed address", async () => {
  for (const [raw, stored] of [
    ["https://songchainn.xyz/n3m3sis/block-is-hot", "https://www.songchainn.com/n3m3sis/block-is-hot"],
    ["https://www.songchainn.xyz/embed/n3m3sis/block-is-hot", "https://www.songchainn.com/embed/n3m3sis/block-is-hot"],
    ["https://songchainn.xyz:443/n3m3sis/block-is-hot", "https://www.songchainn.com/n3m3sis/block-is-hot"],
    ["https://songchainn.xyz/n3m3sis", "https://www.songchainn.com/n3m3sis"],
  ]) {
    const seen: string[] = [];
    const snap = await resolveMedia(raw, { fetchFn: fakeFetch({}, seen), lookupFn: publicDns });
    assert.equal(snap.url, stored, raw);
    assert.deepEqual(seen, [stored], raw);
  }
});

test("every spelling of an old link is read and stored on songchainn.com", async () => {
  for (const raw of [
    "https://songchainn.xyz./n3m3sis",
    "https://music.songchainn.xyz/n3m3sis",
    "https://songchainn.xyz:8443/n3m3sis",
    "https://songch%61inn.xyz/n3m3sis",
  ]) {
    const seen: string[] = [];
    const snap = await resolveMedia(raw, { fetchFn: fakeFetch({}, seen), lookupFn: publicDns });
    assert.equal(snap.url, "https://www.songchainn.com/n3m3sis", raw);
    assert.deepEqual(seen, ["https://www.songchainn.com/n3m3sis"], raw);
  }
});
