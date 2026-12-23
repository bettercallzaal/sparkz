import { lookup as dnsLookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { Readable } from "node:stream";
import { songchainnLink } from "../songchainn-site";
import { providerFor, type ProviderId } from "./providers";

// Turns a link into a media snapshot (research doc 2491, PR 1). Resolved once, when an owner
// saves the link; pages render the stored snapshot and never fetch on view.
//   - An allowlisted player link: the embed URL Sparkz builds, plus title and art from the
//     provider's oEmbed (a fixed provider host) or, for Apple Music, its Open Graph tags.
//   - Any other https link: an Open Graph card (title, description, image, the link).
// Fetching a pasted URL is a server-side request on the user's behalf, so it is fenced:
// https only, default port, every resolved address must be public, no redirects followed,
// 5 second timeout, 1.5 MB cap. oEmbed HTML is never rendered: only an iframe src on the
// provider's own embed host is taken from it (Audius).

export type MediaSnapshot = {
  url: string;
  kind: "player" | "card";
  provider: ProviderId | null;
  embedUrl: string | null;
  title: string | null;
  author: string | null;
  image: string | null;
  description: string | null;
  height: number | null;
  allow: string | null;
  referrerPolicy: string | null;
};

export type FetchLike = (url: string, init: { signal: AbortSignal; redirect: "manual"; headers: Record<string, string>; pinnedAddress?: string; servername?: string }) => Promise<Response>;
export type LookupLike = (host: string) => Promise<{ address: string; family: number }[]>;

export interface ResolveDeps {
  fetchFn?: FetchLike;
  lookupFn?: LookupLike;
}

const TIMEOUT_MS = 5000;
const MAX_BYTES = 1_500_000;
const UA = "SparkzBot/1.0 (+https://trysparkz.com)";

export class EmbedError extends Error {}

/** True for loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (v === 6) {
    const words = expandIpv6(ip);
    if (!words) return true;
    const embedded = (first: number, second: number) => isPrivateAddress(ipv4FromWords(first, second));
    if (words.slice(0, 5).every((n) => n === 0) && words[5] === 0xffff) return embedded(words[6], words[7]);
    if (words[0] === 0x0064 && words[1] === 0xff9b) {
      if (words[2] === 1) return true; // local-use NAT64 prefix 64:ff9b:1::/48
      if (words.slice(2, 6).every((n) => n === 0)) return embedded(words[6], words[7]);
    }
    if (words[0] === 0x2002) return embedded(words[1], words[2]); // 6to4
    if (words[0] === 0x2001 && words[1] === 0) return true; // Teredo
    if (words.slice(0, 6).every((n) => n === 0) && (words[6] !== 0 || words[7] > 1)) return embedded(words[6], words[7]); // IPv4-compatible
    return words.every((n) => n === 0) ||
      (words.slice(0, 7).every((n) => n === 0) && words[7] === 1) ||
      (words[0] & 0xfe00) === 0xfc00 || // unique-local
      (words[0] & 0xffc0) === 0xfe80 || // link-local
      (words[0] & 0xff00) === 0xff00; // multicast
  }
  return true; // not an IP at all: refuse
}

function ipv4FromWords(high: number, low: number): string {
  return `${high >>> 8}.${high & 255}.${low >>> 8}.${low & 255}`;
}

function expandIpv6(ip: string): number[] | null {
  const lower = ip.toLowerCase();
  const dotted = lower.match(/(\d+\.\d+\.\d+\.\d+)$/);
  let input = lower;
  if (dotted) {
    const octets = dotted[1].split(".").map(Number);
    if (octets.some((n) => n > 255)) return null;
    input = `${lower.slice(0, -dotted[1].length)}${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
  }
  const halves = input.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":").map((x) => Number.parseInt(x, 16)) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":").map((x) => Number.parseInt(x, 16)) : [];
  const missing = 8 - left.length - right.length;
  if (missing < (halves.length === 2 ? 1 : 0) || [...left, ...right].some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff)) return null;
  return [...left, ...Array(missing).fill(0), ...right];
}

const pinnedFetch: FetchLike = (url, init) => new Promise((resolve, reject) => {
  const u = new URL(url);
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const address = init.pinnedAddress;
  if (!address) return reject(new EmbedError("missing pinned address"));
  const family = isIP(address);
  const req = httpsRequest(u, {
    method: "GET",
    signal: init.signal,
    headers: init.headers,
    servername: init.servername ?? (isIP(host) ? undefined : host),
    lookup: (_hostname, options, callback) => {
      if (options && typeof options === "object" && "all" in options) {
        (callback as (err: null, addresses: { address: string; family: number }[]) => void)(null, [{ address, family }]);
      } else {
        (callback as (err: null, address: string, family: number) => void)(null, address, family);
      }
    },
  }, (res) => {
    const body = res.statusCode === 204 || res.statusCode === 304 ? null : Readable.toWeb(res) as ReadableStream;
    resolve(new Response(body, {
      status: res.statusCode ?? 502,
      headers: res.headers as HeadersInit,
    }));
  });
  req.once("error", reject);
  req.end();
});

const defaultLookup: LookupLike = async (host) => dnsLookup(host, { all: true, verbatim: true });

/** A GET that only reaches public https hosts, follows no redirect and reads at most MAX_BYTES. */
export async function safeGet(raw: string, deps: ResolveDeps = {}): Promise<{ status: number; type: string; body: string }> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new EmbedError("not a URL");
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) throw new EmbedError("https links only");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host, family: isIP(host) }] : await (deps.lookupFn ?? defaultLookup)(host);
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new EmbedError("that host is not public");
  const address = addrs[0].address;

  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const res = await (deps.fetchFn ?? pinnedFetch)(u.toString(), {
    signal,
    redirect: "manual",
    headers: { "user-agent": UA, accept: "text/html,application/json;q=0.9,*/*;q=0.5", host },
    pinnedAddress: address,
    servername: isIP(host) ? undefined : host,
  });
  const type = res.headers.get("content-type") ?? "";
  if (!res.body) return { status: res.status, type, body: "" };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(Math.min(size, MAX_BYTES));
  let off = 0;
  for (const c of chunks) {
    buf.set(c.subarray(0, Math.max(0, buf.length - off)), off);
    off += c.byteLength;
  }
  return { status: res.status, type, body: new TextDecoder().decode(buf) };
}

const decodeEntities = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** Open Graph / Twitter tags from an HTML page (first match wins). */
export function readMeta(html: string): { title: string | null; description: string | null; image: string | null } {
  const head = html.slice(0, 200_000);
  const tag = (names: string[]) => {
    for (const n of names) {
      const re = new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*>`, "i");
      const m = head.match(re);
      const c = m?.[0].match(/content=["']([^"']*)["']/i);
      if (c && c[1].trim()) return decodeEntities(c[1].trim()).slice(0, 300);
    }
    return null;
  };
  const titleTag = head.match(/<title[^>]*>([^<]{1,300})<\/title>/i)?.[1];
  const image = tag(["og:image", "og:image:url", "twitter:image"]);
  return {
    title: tag(["og:title", "twitter:title"]) ?? (titleTag ? decodeEntities(titleTag.trim()) : null),
    description: tag(["og:description", "twitter:description", "description"]),
    image: image && /^https:\/\//.test(image) ? image : null,
  };
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);
const httpsOrNull = (v: unknown) => (typeof v === "string" && /^https:\/\//.test(v) ? v : null);

/** Resolve a link into a snapshot. Throws EmbedError for links that cannot be shown. */
export async function resolveMedia(input: string, deps: ResolveDeps = {}): Promise<MediaSnapshot> {
  // songchainn.xyz lapsed: move such a link to songchainn.com before it is read or stored. The
  // parsed form is checked so ":443" cannot slip past; every other link stays as typed.
  const parsed = URL.canParse(input) ? new URL(input).href : input;
  const moved = songchainnLink(parsed);
  const raw = moved === parsed ? input : moved;
  const hit = providerFor(raw);
  if (hit) {
    const { provider: p, url } = hit;
    let embedUrl = p.embed(url);
    let title: string | null = null;
    let author: string | null = null;
    let image: string | null = null;
    if (p.oembed) {
      try {
        const r = await safeGet(p.oembed(url.toString()), deps);
        if (r.status === 200) {
          const j = JSON.parse(r.body) as Record<string, unknown>;
          title = str(j.title);
          author = str(j.author_name);
          image = httpsOrNull(j.thumbnail_url);
          if (!embedUrl && p.embedFromOembed && typeof j.html === "string") {
            const src = j.html.match(/<iframe[^>]+src=["']([^"']+)["']/i)?.[1];
            if (src && src.startsWith(p.embedFromOembed)) embedUrl = decodeEntities(src);
          }
        }
      } catch {
        /* metadata is optional; the player still works */
      }
    } else {
      try {
        const r = await safeGet(url.toString(), deps);
        if (r.status === 200 && /html/i.test(r.type)) ({ title, image } = readMeta(r.body));
      } catch {
        /* optional */
      }
    }
    if (embedUrl) {
      return { url: url.toString(), kind: "player", provider: p.id, embedUrl, title, author, image, description: null, height: p.height, allow: p.allow, referrerPolicy: p.referrerPolicy };
    }
    // An allowlisted host but not a playable item (an artist page, a search): a card.
    return { url: url.toString(), kind: "card", provider: p.id, embedUrl: null, title, author, image, description: null, height: null, allow: null, referrerPolicy: null };
  }

  const r = await safeGet(raw, deps);
  if (r.status >= 300 && r.status < 400) {
    return { url: raw, kind: "card", provider: null, embedUrl: null, title: null, author: null, image: null, description: null, height: null, allow: null, referrerPolicy: null };
  }
  const meta = r.status === 200 && /html/i.test(r.type) ? readMeta(r.body) : { title: null, description: null, image: null };
  return { url: raw, kind: "card", provider: null, embedUrl: null, title: meta.title, author: null, image: meta.image, description: meta.description, height: null, allow: null, referrerPolicy: null };
}
