// Agent config - loaded from env, validated once at startup. Fails fast with a
// clear message so a misconfigured agent never silently does nothing.

export type Autonomy = "propose" | "confidence" | "auto";

export interface Config {
  capsuleSlug: string;
  apiBase: string;
  adminToken: string;
  autonomy: Autonomy;
  confidenceThreshold: number; // 0..1, used when autonomy === "confidence"
  pollIntervalMs: number;
  maxCastsPerTick: number; // cap on publishes (approve + cast) in one tick
  dryRun: boolean;
  neynar: { apiKey: string; signerUuid: string } | null;
  discordWebhook: string | null;
}

function req(name: string, value: string | undefined): string {
  if (!value || !value.trim()) {
    throw new Error(`Missing required env: ${name}`);
  }
  return value.trim();
}

// Below this the loop hammers our own API. NaN or a typo used to make setInterval
// fire about every 1 ms, so refuse anything that is not a whole number >= 10s.
export const MIN_POLL_INTERVAL_MS = 10_000;
// setInterval holds the delay in a signed 32-bit int; Node turns anything larger into 1 ms.
export const MAX_POLL_INTERVAL_MS = 2_147_483_647;

export function parsePollInterval(raw: string | undefined): number {
  const value = raw === undefined || raw.trim() === "" ? 60_000 : Number(raw.trim());
  if (!Number.isInteger(value) || value < MIN_POLL_INTERVAL_MS || value > MAX_POLL_INTERVAL_MS) {
    throw new Error(
      `AGENT_POLL_INTERVAL_MS must be a whole number of ms from ${MIN_POLL_INTERVAL_MS} to ${MAX_POLL_INTERVAL_MS}, got: ${raw}`,
    );
  }
  return value;
}

export function parseMaxCastsPerTick(raw: string | undefined): number {
  const value = raw === undefined || raw.trim() === "" ? 1 : Number(raw.trim());
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`AGENT_MAX_CASTS_PER_TICK must be a whole number >= 1, got: ${raw}`);
  }
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const autonomy = (env.AGENT_AUTONOMY ?? "propose") as Autonomy;
  if (!["propose", "confidence", "auto"].includes(autonomy)) {
    throw new Error(`AGENT_AUTONOMY must be propose|confidence|auto, got: ${autonomy}`);
  }

  const neynarKey = env.NEYNAR_API_KEY?.trim();
  const signer = env.NEYNAR_SIGNER_UUID?.trim();

  return {
    capsuleSlug: req("CAPSULE_SLUG", env.CAPSULE_SLUG),
    apiBase: (env.SPARKZ_API_BASE ?? "https://trysparkz.com").replace(/\/$/, ""),
    adminToken: req("SPARKZ_ADMIN_TOKEN", env.SPARKZ_ADMIN_TOKEN),
    autonomy,
    confidenceThreshold: Number(env.AGENT_CONFIDENCE_THRESHOLD ?? "0.75"),
    pollIntervalMs: parsePollInterval(env.AGENT_POLL_INTERVAL_MS),
    maxCastsPerTick: parseMaxCastsPerTick(env.AGENT_MAX_CASTS_PER_TICK),
    dryRun: (env.AGENT_DRY_RUN ?? "false").toLowerCase() === "true",
    neynar: neynarKey && signer ? { apiKey: neynarKey, signerUuid: signer } : null,
    discordWebhook: env.DISCORD_APPROVAL_WEBHOOK?.trim() || null,
  };
}
