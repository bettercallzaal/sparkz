// Reads from a Hypersnap (or Snapchain) node over its HTTP API. No API key, no hosted
// service in between: the node is the source (ZAOresearch 2485, "Sparkz as a Hypersnap
// client", PR 1 of 3). Writes (signed messages) come in PR 2.
//
// HYPERSNAP_NODE_URL picks the node; the default is Quilibrium's public read node.
// Every read is cached by Next's fetch cache for CACHE_SECONDS, so a Hearth page does
// not hit the node on every view. A node that is down returns null, never throws into
// a page: callers show what they have without it. A node that accepts the connection and
// never answers is cut off after NODE_TIMEOUT_MS, so a Hearth page cannot hang on it.

export const DEFAULT_NODE_URL = "https://haatz.quilibrium.com";
export const CACHE_SECONDS = 300;
export const NODE_TIMEOUT_MS = 2000;

export function nodeUrl(): string {
  const raw = (process.env.HYPERSNAP_NODE_URL ?? "").trim();
  return (raw || DEFAULT_NODE_URL).replace(/\/+$/, "");
}

// The second node, asked only when the first has nothing for an account (ZAOresearch 2781).
// Since the Hypersnap/Snapchain split (~12 Nov 2026) haatz has added no new FID: on 10 Dec it
// still counted 3,358,375 registrations against 3,360,152 on Farcaster's own node, so anyone
// who joined Farcaster after ~19 Nov read as "no such user". Profile, name and address reads
// retry here when the first node comes back empty. HYPERSNAP_FALLBACK_URL="off" turns it off.
export const DEFAULT_FALLBACK_URL = "https://snap.farcaster.xyz:3381";

export function fallbackUrl(): string | null {
  const raw = (process.env.HYPERSNAP_FALLBACK_URL ?? "").trim();
  if (raw.toLowerCase() === "off") return null;
  const url = (raw || DEFAULT_FALLBACK_URL).replace(/\/+$/, "");
  return url === nodeUrl() ? null : url;
}

// --- the shapes the node returns (the parts Sparkz reads) ---

export type NodeMessage<T = Record<string, unknown>> = {
  hash: string;
  data: { type: string; fid: number; timestamp: number; network: string } & T;
};

type UserDataBody = { userDataBody: { type: string; value: string } };
type CastAddBody = {
  castAddBody: {
    text: string;
    parentUrl?: string | null;
    parentCastId?: { fid: number; hash: string } | null;
    embeds?: { url?: string; castId?: { fid: number; hash: string } }[];
    mentions?: number[];
  };
};

export type HypersnapProfile = {
  fid: number;
  username: string | null;
  display: string | null;
  pfp: string | null;
  bio: string | null;
  url: string | null;
  twitter: string | null;
  address: string | null; // primary Ethereum address the user set, if any
};

export type HypersnapCast = {
  hash: string;
  fid: number;
  text: string;
  timestamp: number; // seconds since the Farcaster epoch (1 Jan 2021)
  at: string; // ISO time
  parentUrl: string | null;
  parentCast: { fid: number; hash: string } | null;
  embeds: string[];
};

export type NodeInfo = {
  version: string;
  messages: number;
  fids: number;
  shards: { id: number; height: number; delay: number }[];
};

// The Farcaster epoch: timestamps on the network count seconds from 1 Jan 2021 UTC.
export const FARCASTER_EPOCH_MS = Date.UTC(2021, 0, 1);
export const toIso = (farcasterSeconds: number) =>
  new Date(FARCASTER_EPOCH_MS + farcasterSeconds * 1000).toISOString();

// --- pure parsing, tested without a network ---

const USER_DATA_FIELDS: Record<string, keyof Omit<HypersnapProfile, "fid">> = {
  USER_DATA_TYPE_USERNAME: "username",
  USER_DATA_TYPE_DISPLAY: "display",
  USER_DATA_TYPE_PFP: "pfp",
  USER_DATA_TYPE_BIO: "bio",
  USER_DATA_TYPE_URL: "url",
  USER_DATA_TYPE_TWITTER: "twitter",
  USER_DATA_PRIMARY_ADDRESS_ETHEREUM: "address",
};

export function parseProfile(fid: number, messages: NodeMessage<UserDataBody>[]): HypersnapProfile {
  const p: HypersnapProfile = { fid, username: null, display: null, pfp: null, bio: null, url: null, twitter: null, address: null };
  for (const m of messages ?? []) {
    const body = m?.data?.userDataBody;
    if (!body) continue;
    const field = USER_DATA_FIELDS[body.type];
    if (!field) continue;
    const value = String(body.value ?? "").trim();
    if (!value) continue;
    if ((field === "pfp" || field === "url") && !/^https?:\/\//i.test(value)) continue;
    p[field] = value;
  }
  return p;
}

export function parseCast(m: NodeMessage<CastAddBody>): HypersnapCast | null {
  const b = m?.data?.castAddBody;
  if (!b || m.data.type !== "MESSAGE_TYPE_CAST_ADD") return null;
  return {
    hash: m.hash,
    fid: m.data.fid,
    text: b.text ?? "",
    timestamp: m.data.timestamp,
    at: toIso(m.data.timestamp),
    parentUrl: b.parentUrl ?? null,
    parentCast: b.parentCastId ?? null,
    embeds: (b.embeds ?? []).map((e) => e.url ?? "").filter(Boolean),
  };
}

export function parseInfo(raw: {
  version?: string;
  dbStats?: { numMessages?: number; numFidRegistrations?: number };
  shardInfos?: { shardId: number; maxHeight: number; blockDelay?: number }[];
}): NodeInfo {
  return {
    version: String(raw?.version ?? "unknown"),
    messages: Number(raw?.dbStats?.numMessages ?? 0),
    fids: Number(raw?.dbStats?.numFidRegistrations ?? 0),
    shards: (raw?.shardInfos ?? []).map((s) => ({ id: s.shardId, height: s.maxHeight, delay: s.blockDelay ?? 0 })),
  };
}

// --- the node ---

async function nodeGet<T>(path: string, params: Record<string, string | number>, fresh = false, base = nodeUrl()): Promise<T | null> {
  const u = new URL(base + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  try {
    const res = await fetch(u, {
      ...(fresh ? { cache: "no-store" as const } : { next: { revalidate: CACHE_SECONDS } }),
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(NODE_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch (err) {
    console.warn(`[sparkz:hypersnap] ${path} failed:`, err instanceof Error ? err.message : err);
    return null;
  }
}

// Ask the first node; when it has nothing for this account (`empty`), ask the fallback node.
// A first node that is down also falls through, so a read only fails when both do.
export async function nodeGetOrFallback<T>(
  path: string,
  params: Record<string, string | number>,
  empty: (r: T) => boolean,
  get: typeof nodeGet = nodeGet,
): Promise<T | null> {
  const first = await get<T>(path, params);
  if (first && !empty(first)) return first;
  const fb = fallbackUrl();
  if (!fb) return first;
  const second = await get<T>(path, params, false, fb);
  return second && !empty(second) ? second : first ?? second;
}

const noMessages = (r: { messages?: unknown[] }) => !r.messages || r.messages.length === 0;

export async function getNodeInfo(): Promise<NodeInfo | null> {
  const raw = await nodeGet<Parameters<typeof parseInfo>[0]>("/v1/info", {});
  return raw ? parseInfo(raw) : null;
}

export async function getProfile(fid: number): Promise<HypersnapProfile | null> {
  if (!Number.isInteger(fid) || fid <= 0) return null;
  const raw = await nodeGetOrFallback<{ messages: NodeMessage<UserDataBody>[] }>("/v1/userDataByFid", { fid }, noMessages);
  if (!raw) return null;
  const p = parseProfile(fid, raw.messages ?? []);
  return p.username || p.display || p.pfp ? p : null;
}

type VerificationBody = {
  verificationAddAddressBody?: { address?: string; protocol?: string };
  verificationAddEthAddressBody?: { address?: string };
};

// Ethereum addresses from a FID's verification messages (/v1/verificationsByFid). Solana
// verifications and malformed addresses are skipped. Lowercased.
export function parseEthVerifications(messages: NodeMessage<VerificationBody>[]): string[] {
  const out: string[] = [];
  for (const m of messages ?? []) {
    const body = m?.data?.verificationAddAddressBody ?? m?.data?.verificationAddEthAddressBody;
    const protocol = (m?.data?.verificationAddAddressBody?.protocol ?? "PROTOCOL_ETHEREUM") as string;
    const addr = String(body?.address ?? "").trim();
    if (protocol !== "PROTOCOL_ETHEREUM" || !/^0x[0-9a-fA-F]{40}$/.test(addr)) continue;
    out.push(addr.toLowerCase());
  }
  return out;
}

// Every Ethereum address on a FID's Farcaster record: the primary address it set (read
// straight from its user data, so a profile with no name or picture still counts) and each
// verified address. Null when either read fails, so a caller can tell "none" from "could
// not check".
export async function getEthAddresses(fid: number): Promise<string[] | null> {
  if (!Number.isInteger(fid) || fid <= 0) return null;
  const [user, verifications] = await Promise.all([
    nodeGetOrFallback<{ messages: NodeMessage<UserDataBody>[] }>("/v1/userDataByFid", { fid }, noMessages),
    nodeGetOrFallback<{ messages: NodeMessage<VerificationBody>[] }>("/v1/verificationsByFid", { fid }, noMessages),
  ]);
  if (!user || !verifications) return null;
  const set = new Set(parseEthVerifications(verifications.messages ?? []));
  const primary = parseProfile(fid, user.messages ?? []).address?.trim().toLowerCase();
  if (primary && /^0x[0-9a-f]{40}$/.test(primary)) set.add(primary);
  return [...set];
}

/** Verified Ethereum addresses only, without the optional primary user-data address. */
export async function getVerifiedEthAddresses(fid: number): Promise<string[] | null> {
  if (!Number.isInteger(fid) || fid <= 0) return null;
  const raw = await nodeGetOrFallback<{ messages: NodeMessage<VerificationBody>[] }>("/v1/verificationsByFid", { fid }, noMessages);
  if (!raw) return null;
  return [...new Set(parseEthVerifications(raw.messages ?? []))];
}

export async function getFidByName(name: string): Promise<number | null> {
  const clean = name.replace(/^@/, "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,15}$/.test(clean)) return null;
  // Native Hypersnap accounts have fids from 2^32 up and the node sends those as JSON
  // strings, so coerce before checking. They fit in a JS number.
  const raw = await nodeGetOrFallback<{ fid?: number | string }>("/v1/userNameProofByName", { name: clean }, (r) => !(Number(r?.fid) > 0));
  const fid = Number(raw?.fid);
  return Number.isSafeInteger(fid) && fid > 0 ? fid : null;
}

// Who owns a Farcaster username: a fid, "free" only when every node asked says there is no
// such name (400 or 404 with NotFound), "unknown" when any of them fails otherwise. Read
// fresh. getFidByName answers null for both of the last two.
export async function usernameOwner(name: string): Promise<number | "free" | "unknown"> {
  let unknown = false;
  for (const base of [nodeUrl(), fallbackUrl()]) {
    if (!base) continue;
    try {
      const res = await fetch(`${base}/v1/userNameProofByName?name=${encodeURIComponent(name)}`, {
        cache: "no-store",
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(NODE_TIMEOUT_MS),
      });
      const text = await res.text();
      if (res.ok) {
        const fid = Number((JSON.parse(text) as { fid?: number | string } | null)?.fid);
        if (Number.isSafeInteger(fid) && fid > 0) return fid;
        unknown = true;
      } else if (!([400, 404].includes(res.status) && text.includes("NotFound"))) {
        unknown = true;
      }
    } catch (err) {
      console.warn("[sparkz:hypersnap] username owner unread:", err instanceof Error ? err.message : err);
      unknown = true;
    }
  }
  return unknown ? "unknown" : "free";
}

// Does the node list this Ed25519 public key (0x + 64 hex) as an active signer for the fid.
// Read fresh: the browser asks right after a KEY_ADD. A node that is down reads as not listed.
export async function signerListed(fid: number, signer: string): Promise<boolean> {
  if (!Number.isSafeInteger(fid) || fid <= 0 || !/^0x[0-9a-f]{64}$/i.test(signer)) return false;
  // the node answers { signer: { key, fid, source, addedAt, ... } } for a live key, an error otherwise
  const raw = await nodeGet<{ signer?: { key?: string; fid?: number | string; removedAt?: number } }>("/v1/signer", { fid, signer }, true);
  const s = raw?.signer;
  return Boolean(s?.key && s.key.toLowerCase() === signer.toLowerCase() && Number(s.fid) === fid && !s.removedAt);
}
