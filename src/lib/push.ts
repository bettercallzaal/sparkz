import { createSign } from "node:crypto";
import { getServiceClient } from "@/lib/supabase/server";
import { linkedKeys } from "@/lib/accounts";
import { hearthOwnerIdentity } from "@/lib/moderation";
import { isPublicReview } from "@/lib/sanitize";

export const PUSH_ENV = {
  firebase: ["FIREBASE_PROJECT_ID", "FIREBASE_CLIENT_EMAIL", "FIREBASE_PRIVATE_KEY"],
} as const;

function configured(names: readonly string[]) { return names.every((name) => Boolean(process.env[name]?.trim())); }
let disabledLogged = false;
export function pushConfigured(platform?: "ios" | "android"): boolean {
  void platform;
  const enabled = configured(PUSH_ENV.firebase);
  if (!enabled && !disabledLogged) {
    console.info("[sparkz:push] disabled because Firebase credentials are unset");
    disabledLogged = true;
  }
  return enabled;
}

// Every call to Google gets a deadline. The Spark and bounty routes await the push after
// their write is saved, so a provider that stalls must not hang the request. Exported so a
// test can shorten it. One notification runs at most `concurrency` sends at a time and starts
// no new ones after `batchMs`, so a long list of devices cannot hold the request either.
export const PUSH_LIMITS = { fetchTimeoutMs: 5000, concurrency: 20, batchMs: 10_000 };

// Runs one Google call, body read included, under the deadline. The timer is an ordinary
// (ref'd) setTimeout cleared in finally: AbortSignal.timeout's timer is unref'd, so with
// nothing else pending the process could settle before the abort ever fired.
async function withDeadline<T>(call: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("push provider timed out")), PUSH_LIMITS.fetchTimeoutMs);
  try { return await call(controller.signal); } finally { clearTimeout(timer); }
}

function b64url(value: string) { return Buffer.from(value).toString("base64url"); }
function normalizedKey(value: string) { return value.replace(/\\n/g, "\n"); }
function jwt(header: Record<string, string>, payload: Record<string, unknown>, key: string, algorithm: "ES256" | "RS256") {
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signer = createSign("SHA256"); signer.update(input); signer.end();
  const signature = signer.sign({ key: normalizedKey(key), dsaEncoding: algorithm === "ES256" ? "ieee-p1363" : undefined }).toString("base64url");
  return `${input}.${signature}`;
}

async function requestAccessToken(): Promise<{ value: string; expiresAt: number }> {
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt({ alg: "RS256", typ: "JWT" }, {
    iss: process.env.FIREBASE_CLIENT_EMAIL!, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }, process.env.FIREBASE_PRIVATE_KEY!, "RS256");
  const body = await withDeadline(async (signal) => {
    const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }), signal });
    if (!response.ok) throw new Error("FCM auth failed");
    return await response.json() as { access_token?: string; expires_in?: number };
  });
  if (!body.access_token) throw new Error("FCM auth response invalid");
  // Renewed a minute early, so a send never starts with a token about to expire.
  return { value: body.access_token, expiresAt: Date.now() + ((body.expires_in ?? 3600) - 60) * 1000 };
}

// One Google access token shared by every send, requests in flight included. A failed
// request is not kept. Keyed by the credentials, so new ones never reuse an old token.
let shared: { key: string; token: Promise<{ value: string; expiresAt: number }> } | null = null;
async function fcmAccessToken(): Promise<string> {
  const key = PUSH_ENV.firebase.map((name) => process.env[name]).join("\n");
  while (shared?.key === key) {
    const held = shared;
    const current = await held.token;
    if (current.expiresAt > Date.now()) return current.value;
    if (shared === held) shared = null;
  }
  const mine = { key, token: requestAccessToken() };
  shared = mine;
  try { return (await mine.token).value; } catch (error) {
    if (shared === mine) shared = null;
    throw error;
  }
}

export type PushEvent = "spark_claimed" | "bounty_update";
export function pushMessage(event: PushEvent, hearth: string) {
  return event === "spark_claimed"
    ? { title: "A Spark was claimed", body: `A new Spark was claimed on ${hearth}.` }
    : { title: "Bounty update", body: `There is an update to a bounty on ${hearth}.` };
}

// "gone" means Google says the app was removed or the token replaced (UNREGISTERED). Only
// that exact code counts: a plain 404 can also mean a wrong project ID, and must not delete
// anyone's device.
async function sendOne(accessToken: string, token: string, message: { title: string; body: string; url: string }): Promise<"sent" | "gone"> {
  return withDeadline(async (signal) => {
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(process.env.FIREBASE_PROJECT_ID!)}/messages:send`, {
      method: "POST", headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({ message: { token, notification: { title: message.title, body: message.body }, data: { url: message.url } } }),
      signal,
    });
    if (response.ok) return "sent";
    if (response.status === 401) shared = null; // refused early: the next notification asks for a new one
    const failure = await response.json().catch(() => null) as { error?: { details?: { errorCode?: string }[] } } | null;
    if (Array.isArray(failure?.error?.details) && failure.error.details.some((d) => d?.errorCode === "UNREGISTERED")) return "gone";
    throw new Error(`FCM send failed (${response.status})`);
  });
}

// Small enough that a full page of devices (MAX_DEVICES each) stays under PostgREST's
// 1000-row cap and the filter fits in a URL.
const USER_BATCH = 50;

async function deviceTokens(userIds: string[]): Promise<string[]> {
  const tokens: string[] = [];
  for (let i = 0; i < userIds.length; i += USER_BATCH) {
    const { data, error } = await getServiceClient().from("push_device_tokens").select("token").in("user_id", userIds.slice(i, i + USER_BATCH));
    if (error) throw error;
    tokens.push(...((data ?? []) as { token: string }[]).map((row) => row.token));
  }
  return tokens;
}

export async function sendPushToUsers(userIds: string[], event: PushEvent, hearthName: string, url: string): Promise<void> {
  if (!pushConfigured() || userIds.length === 0) return;
  try {
    const tokens = await deviceTokens([...new Set(userIds)]);
    if (tokens.length === 0) return;
    const accessToken = await fcmAccessToken();
    const message = { ...pushMessage(event, hearthName), url };
    const stopAt = Date.now() + PUSH_LIMITS.batchMs;
    let next = 0;
    let failed = 0;
    // Each worker takes the next token until none are left. One failed send is counted and
    // the rest still go out.
    const worker = async () => {
      while (next < tokens.length && Date.now() < stopAt) {
        const token = tokens[next++];
        try {
          if (await sendOne(accessToken, token, message) === "gone") {
            const { error } = await getServiceClient().from("push_device_tokens").delete().eq("token", token);
            if (error) throw new Error(error.message);
          }
        } catch (error) {
          failed++;
          if (failed === 1) console.error("[sparkz:push.send]", error instanceof Error ? error.message : "unknown");
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PUSH_LIMITS.concurrency, tokens.length) }, worker));
    const skipped = tokens.length - next;
    if (failed || skipped) console.error(`[sparkz:push.send] ${failed} failed and ${skipped} not started, of ${tokens.length}`);
  } catch (error) {
    console.error("[sparkz:push.send]", error instanceof Error ? error.message : "unknown");
  }
}

// Call when Sparkz records a newly claimed Spark. Hearths currently identify owners by
// Farcaster FID, matching the existing ownership model.
export async function notifySparkClaimed(hearthId: string, sparkTitle: string): Promise<void> {
  if (!pushConfigured()) return;
  try {
    const { data, error } = await getServiceClient().from("hearths").select("name, slug, owner_fid").eq("id", hearthId).maybeSingle();
    if (error) throw error;
    const hearth = data as { name: string; slug: string; owner_fid: number | null } | null;
    if (hearth?.owner_fid) await sendPushToUsers([`fid:${hearth.owner_fid}`], "spark_claimed", `${hearth.name}: ${sparkTitle}`, `/c/${hearth.slug}`);
  } catch (error) { console.error("[sparkz:push.claim]", error instanceof Error ? error.message : "unknown"); }
}

// The backers who may be told about this Hearth, by the same rules as its page: a pending or
// rejected Hearth is only its owner's to see, and a block in either direction hides it. A
// failed read throws, so nobody is notified (fail closed).
const BLOCK_BATCH = 100;

async function allowedBackers(
  hearth: { metadata: unknown; owner_fid: number | null; owner_wallet: string | null },
  backerIds: string[],
): Promise<string[]> {
  const people = await linkedKeys(backerIds);
  const ownerKeys = [hearth.owner_fid ? `fid:${hearth.owner_fid}` : null, hearth.owner_wallet?.toLowerCase() ?? null]
    .filter((key): key is string => key !== null);
  const visible = [...people].filter(([, keys]) => isPublicReview(hearth.metadata) || ownerKeys.some((key) => keys.has(key)));
  const owner = hearthOwnerIdentity(hearth);
  if (!owner || visible.length === 0) return visible.map(([id]) => id);

  const all = [...new Set(visible.flatMap(([, keys]) => [...keys]))];
  const blocked = new Set<string>();
  const db = getServiceClient();
  for (let i = 0; i < all.length; i += BLOCK_BATCH) {
    const batch = all.slice(i, i + BLOCK_BATCH);
    const [byOwner, byBacker] = await Promise.all([
      db.from("user_blocks").select("blocked_id").eq("blocker_id", owner).in("blocked_id", batch),
      db.from("user_blocks").select("blocker_id").eq("blocked_id", owner).in("blocker_id", batch),
    ]);
    if (byOwner.error) throw byOwner.error;
    if (byBacker.error) throw byBacker.error;
    for (const row of (byOwner.data ?? []) as { blocked_id: string }[]) blocked.add(row.blocked_id);
    for (const row of (byBacker.data ?? []) as { blocker_id: string }[]) blocked.add(row.blocker_id);
  }
  return visible.filter(([, keys]) => ![...keys].some((key) => blocked.has(key))).map(([id]) => id);
}

// Called when a bounty is recorded or its tracked state changes. Only actual backers
// receive the update; the backer identities come from the private ledger rows.
export async function notifyBountyBackers(hearthId: string): Promise<void> {
  if (!pushConfigured()) return;
  try {
    const db = getServiceClient();
    const [{ data: hearth, error: hearthError }, { data: backers, error: backersError }] = await Promise.all([
      db.from("hearths").select("name, slug, metadata, owner_fid, owner_wallet").eq("id", hearthId).maybeSingle(),
      db.from("hearth_backers").select("backer_id").eq("hearth_id", hearthId).eq("kind", "backing"),
    ]);
    if (hearthError) throw hearthError;
    if (backersError) throw backersError;
    const h = hearth as { name: string; slug: string; metadata: unknown; owner_fid: number | null; owner_wallet: string | null } | null;
    if (!h) return;
    const allowed = await allowedBackers(h, ((backers ?? []) as { backer_id: string }[]).map((row) => row.backer_id));
    await sendPushToUsers(allowed, "bounty_update", h.name, `/c/${h.slug}?tab=bounties`);
  } catch (error) { console.error("[sparkz:push.bounty]", error instanceof Error ? error.message : "unknown"); }
}
