// SONGCHAINN partner fee split for token launches on SONGCHAINN Hearths.
//
// Empire's get-token-config pays the creator 8000 bps of the post-Clanker reward pool and
// Empire's own wallet 2000 bps. On a Hearth that SONGCHAINN mirrors (metadata.partner =
// "songchainn"), the creator's 8000 is re-split before the owner signs:
//   artist (the creator)        90% of 8000 = 7200 bps
//   SONGCHAINN fan pool          5% of 8000 =  400 bps  paid out to the song's holders
//   SONGCHAINN $SONGCHAINN buyer  5% of 8000 =  400 bps  swapped into $SONGCHAINN for the artist
// Empire's 2000 bps is never touched, so Empire's deploy-empire check still passes.
//
// Off unless both partner wallets are configured. The two wallets are the ONLY extra
// recipients the launch check accepts, and only on a partner Hearth.

export interface PartnerSplit {
  fanPool: string;
  converter: string;
  fanBps: number; // out of the creator's share, in bps of 10000 (500 = 5%)
  converterBps: number;
}

const ADDR = /^0x[0-9a-fA-F]{40}$/;

export const SONGCHAINN_FAN_SHARE_BPS = 500;
export const SONGCHAINN_CONVERTER_SHARE_BPS = 500;

/** The split for a Hearth, or null when it is not a SONGCHAINN Hearth or the wallets are unset. */
export function songchainnSplitFor(
  hearth: { metadata?: Record<string, unknown> | null },
  env: Record<string, string | undefined> = process.env,
): PartnerSplit | null {
  if (hearth.metadata?.partner !== "songchainn") return null;
  const fanPool = (env.SPARKZ_SONGCHAINN_FAN_POOL ?? "").trim();
  const converter = (env.SPARKZ_SONGCHAINN_CONVERTER ?? "").trim();
  if (!ADDR.test(fanPool) || !ADDR.test(converter)) return null;
  if (fanPool.toLowerCase() === converter.toLowerCase()) return null;
  return {
    fanPool,
    converter,
    fanBps: SONGCHAINN_FAN_SHARE_BPS,
    converterBps: SONGCHAINN_CONVERTER_SHARE_BPS,
  };
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const num = (v: unknown): number => (typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN);

/**
 * Re-splits every creator recipient row of Empire's config. Each creator row keeps 90% and
 * gives 5% + 5% to the partner wallets (rounding goes to the creator). Rows for anyone else
 * (Empire) pass through untouched. Returns a new config; the input is not changed.
 */
export function applyPartnerSplit(config: unknown, creator: string, split: PartnerSplit): unknown {
  const c = obj(config);
  const rewards = obj(c.rewards);
  const list = Array.isArray(rewards.recipients) ? (rewards.recipients as unknown[]) : [];
  const me = creator.toLowerCase();
  let fan = 0;
  let conv = 0;
  const kept = list.map((r) => {
    const o = obj(r);
    if (String(o.recipient ?? "").toLowerCase() !== me) return r;
    const bps = num(o.bps);
    if (!Number.isFinite(bps) || bps <= 0) return r;
    const f = Math.floor((bps * split.fanBps) / 10000);
    const v = Math.floor((bps * split.converterBps) / 10000);
    fan += f;
    conv += v;
    return { ...o, bps: bps - f - v };
  });
  if (fan === 0 && conv === 0) return config;
  const token = "Both";
  const added = [
    // admin = the partner wallet itself, so only SONGCHAINN can redirect its own share.
    { admin: split.fanPool, recipient: split.fanPool, bps: fan, token },
    { admin: split.converter, recipient: split.converter, bps: conv, token },
  ].filter((r) => r.bps > 0);
  return { ...c, rewards: { ...rewards, recipients: [...kept, ...added] } };
}
