import { createSign } from "node:crypto";
import { connect } from "node:http2";
import { getServiceClient } from "@/lib/supabase/server";

export const PUSH_ENV = {
  apns: ["SPARKZ_APNS_KEY_ID", "SPARKZ_APNS_TEAM_ID", "SPARKZ_APNS_PRIVATE_KEY", "SPARKZ_APNS_BUNDLE_ID"],
  fcm: ["SPARKZ_FCM_PROJECT_ID", "SPARKZ_FCM_CLIENT_EMAIL", "SPARKZ_FCM_PRIVATE_KEY"],
} as const;

function configured(names: readonly string[]) { return names.every((name) => Boolean(process.env[name]?.trim())); }
export function pushConfigured(platform?: "ios" | "android"): boolean {
  if (platform === "ios") return configured(PUSH_ENV.apns);
  if (platform === "android") return configured(PUSH_ENV.fcm);
  return configured(PUSH_ENV.apns) || configured(PUSH_ENV.fcm);
}

function b64url(value: string) { return Buffer.from(value).toString("base64url"); }
function normalizedKey(value: string) { return value.replace(/\\n/g, "\n"); }
function jwt(header: Record<string, string>, payload: Record<string, unknown>, key: string, algorithm: "ES256" | "RS256") {
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signer = createSign("SHA256"); signer.update(input); signer.end();
  const signature = signer.sign({ key: normalizedKey(key), dsaEncoding: algorithm === "ES256" ? "ieee-p1363" : undefined }).toString("base64url");
  return `${input}.${signature}`;
}

async function apnsToken() {
  return jwt({ alg: "ES256", kid: process.env.SPARKZ_APNS_KEY_ID! }, { iss: process.env.SPARKZ_APNS_TEAM_ID!, iat: Math.floor(Date.now() / 1000) }, process.env.SPARKZ_APNS_PRIVATE_KEY!, "ES256");
}

async function fcmAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt({ alg: "RS256", typ: "JWT" }, {
    iss: process.env.SPARKZ_FCM_CLIENT_EMAIL!, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }, process.env.SPARKZ_FCM_PRIVATE_KEY!, "RS256");
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!response.ok) throw new Error("FCM auth failed");
  const body = await response.json() as { access_token?: string };
  if (!body.access_token) throw new Error("FCM auth response invalid");
  return body.access_token;
}

async function postApns(token: string, deviceToken: string, topic: string, payload: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const client = connect("https://api.push.apple.com");
    client.once("error", reject);
    const request = client.request({
      ":method": "POST",
      ":path": `/3/device/${encodeURIComponent(deviceToken)}`,
      authorization: `bearer ${token}`,
      "apns-topic": topic,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "content-type": "application/json",
    });
    let status = 0;
    request.on("response", (headers) => { status = Number(headers[":status"] ?? 0); });
    request.once("error", (error) => { client.close(); reject(error); });
    request.once("end", () => {
      client.close();
      if (status >= 200 && status < 300) resolve();
      else reject(new Error("APNs send failed"));
    });
    request.resume();
    request.end(payload);
  });
}

export type PushEvent = "spark_claimed" | "bounty_update";
export function pushMessage(event: PushEvent, hearth: string) {
  return event === "spark_claimed"
    ? { title: "A Spark was claimed", body: `A new Spark was claimed on ${hearth}.` }
    : { title: "Bounty update", body: `There is an update to a bounty on ${hearth}.` };
}

async function sendOne(row: { token: string; platform: "ios" | "android" }, message: { title: string; body: string; url: string }) {
  if (row.platform === "ios" && pushConfigured("ios")) {
    const token = await apnsToken();
    await postApns(token, row.token, process.env.SPARKZ_APNS_BUNDLE_ID!, JSON.stringify({ aps: { alert: { title: message.title, body: message.body }, sound: "default" }, url: message.url }));
  }
  if (row.platform === "android" && pushConfigured("android")) {
    const accessToken = await fcmAccessToken();
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(process.env.SPARKZ_FCM_PROJECT_ID!)}/messages:send`, {
      method: "POST", headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({ message: { token: row.token, notification: { title: message.title, body: message.body }, data: { url: message.url } } }),
    });
    if (!response.ok) throw new Error("FCM send failed");
  }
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
