import { createSign } from "node:crypto";
import { getServiceClient } from "@/lib/supabase/server";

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
// test can shorten it.
export const PUSH_LIMITS = { fetchTimeoutMs: 5000 };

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

async function fcmAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt({ alg: "RS256", typ: "JWT" }, {
    iss: process.env.FIREBASE_CLIENT_EMAIL!, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }, process.env.FIREBASE_PRIVATE_KEY!, "RS256");
  const body = await withDeadline(async (signal) => {
    const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }), signal });
    if (!response.ok) throw new Error("FCM auth failed");
    return await response.json() as { access_token?: string };
  });
  if (!body.access_token) throw new Error("FCM auth response invalid");
  return body.access_token;
}

export type PushEvent = "spark_claimed" | "bounty_update";
export function pushMessage(event: PushEvent, hearth: string) {
  return event === "spark_claimed"
    ? { title: "A Spark was claimed", body: `A new Spark was claimed on ${hearth}.` }
    : { title: "Bounty update", body: `There is an update to a bounty on ${hearth}.` };
}

async function sendOne(row: { token: string; platform: "ios" | "android" }, message: { title: string; body: string; url: string }) {
  const accessToken = await fcmAccessToken();
  await withDeadline(async (signal) => {
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(process.env.FIREBASE_PROJECT_ID!)}/messages:send`, {
      method: "POST", headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({ message: { token: row.token, notification: { title: message.title, body: message.body }, data: { url: message.url } } }),
      signal,
    });
    if (!response.ok) throw new Error("FCM send failed");
  });
}

export async function sendPushToUsers(userIds: string[], event: PushEvent, hearthName: string, url: string): Promise<void> {
  if (!pushConfigured() || userIds.length === 0) return;
  try {
    const { data, error } = await getServiceClient().from("push_device_tokens").select("token, platform").in("user_id", [...new Set(userIds)]);
    if (error) throw error;
    const message = { ...pushMessage(event, hearthName), url };
    await Promise.all(((data ?? []) as { token: string; platform: "ios" | "android" }[]).map((row) => sendOne(row, message)));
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

// Called when a bounty is recorded or its tracked state changes. Only actual backers
// receive the update; the backer identities come from the private ledger rows.
export async function notifyBountyBackers(hearthId: string): Promise<void> {
  if (!pushConfigured()) return;
  try {
    const db = getServiceClient();
    const [{ data: hearth, error: hearthError }, { data: backers, error: backersError }] = await Promise.all([
      db.from("hearths").select("name, slug").eq("id", hearthId).maybeSingle(),
      db.from("hearth_backers").select("backer_id").eq("hearth_id", hearthId).eq("kind", "backing"),
    ]);
    if (hearthError) throw hearthError;
    if (backersError) throw backersError;
    const h = hearth as { name: string; slug: string } | null;
    if (h) await sendPushToUsers(((backers ?? []) as { backer_id: string }[]).map((row) => row.backer_id), "bounty_update", h.name, `/c/${h.slug}?tab=bounties`);
  } catch (error) { console.error("[sparkz:push.bounty]", error instanceof Error ? error.message : "unknown"); }
}
