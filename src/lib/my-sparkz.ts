// My Hearths and My Sparkz, the two middle tabs of the iPhone app's bottom bar.
// Pure, so they are unit-tested; /api/me/hearths and /api/me/sparkz read the rows and
// apply these.
//
// My Hearths: the Hearths the signed-in person owns (hearths.owner_fid, or owner_wallet
// for a wallet session) or contributes to (a hearth_backers row keyed by them: a boost, a
// backing or a collectable; or a team_signups row with their wallet).
//
// My Sparkz (Zaal, 25 Nov 2026: "the sparkz someone owns in what hearth they lie in"):
// the Sparks the person started or holds, each with the Hearth it lives in:
//   - a Spark row they created (sparks.created_by_fid): a moment, token, NFT, bounty or event;
//   - a poidh bounty on a Hearth they own (hearth_bounties; POST /api/hearth-bounties
//     records one only after the owner's own wallet created it);
//   - the token Spark of a Hearth they own (hearths.metadata.spark, lib/token-spark.ts);
//   - a boost they gave (hearth_backers kind 'boost'), one row per Hearth.
// Filters, counts, sort, empty states and each row's next action are in
// lib/my-sparkz-view.ts, which the page imports (this file pulls viem; that one does not).
// Word note: the code sometimes calls a whole Hearth a "spark" (hearths.status 'spark',
// YourSparks.tsx). Here a Spark is always a thing that lives on a Hearth.

import { readTokenSpark } from "@/lib/token-spark";
import { hearthLogo } from "@/lib/hearth-logo";
import { poidhBountyUrl, poidhUrlId } from "@/lib/poidh/abi";
import type { BountyStatus } from "@/lib/poidh/vote-state";

export type HearthRow = {
  id: string;
  slug: string;
  name: string;
  type: string;
  status: string;
  metadata?: unknown;
  created_at?: string;
};

export type HearthRef = { slug: string; name: string; href: string };

// ---------- My Hearths ----------

export type MyHearthRole = "owner" | "backer" | "team";

export type MyHearth = {
  slug: string;
  name: string;
  type: string;
  status: string;
  review: string | null;
  roles: MyHearthRole[];
  last_at: string;
};

function review(metadata: unknown): string | null {
  const r = (metadata as { review?: unknown } | null | undefined)?.review;
  return typeof r === "string" ? r : null;
}

/**
 * Owned Hearths first (newest first), then the ones they contribute to (most recent
 * contribution first). `hearths` holds every Hearth row the route could read; a
 * contribution whose Hearth is missing (not public, or deleted) is dropped.
 */
export function assembleMyHearths(input: {
  owned: HearthRow[];
  backings: { hearth_id: string; created_at: string }[];
  team: { hearth_id: string; created_at: string }[];
  hearths: HearthRow[];
}): MyHearth[] {
  const byId = new Map(input.hearths.map((h) => [h.id, h]));
  for (const h of input.owned) byId.set(h.id, h);
  const out = new Map<string, MyHearth>();

  const add = (id: string, role: MyHearthRole, at: string) => {
    const h = byId.get(id);
    if (!h) return;
    const cur = out.get(id);
    if (!cur) {
      out.set(id, { slug: h.slug, name: h.name, type: h.type, status: h.status, review: review(h.metadata), roles: [role], last_at: at });
      return;
    }
    if (!cur.roles.includes(role)) cur.roles.push(role);
    if (at > cur.last_at) cur.last_at = at;
  };

  for (const h of input.owned) add(h.id, "owner", h.created_at ?? "");
  for (const b of input.backings) add(b.hearth_id, "backer", b.created_at);
  for (const t of input.team) add(t.hearth_id, "team", t.created_at);

  const all = [...out.values()];
  const owner = all.filter((h) => h.roles.includes("owner"));
  const rest = all.filter((h) => !h.roles.includes("owner"));
  const newest = (a: MyHearth, b: MyHearth) => (a.last_at < b.last_at ? 1 : a.last_at > b.last_at ? -1 : 0);
  return [...owner.sort(newest), ...rest.sort(newest)];
}

// ---------- My Sparkz ----------

export type MySparkKind = "moment" | "token" | "nft" | "bounty" | "event" | "boost";
export type MySparkRole = "started" | "posted" | "launched" | "boosted";
export type SparkStatus = "planned" | "live" | "ended" | "cancelled";

// A poidh bounty as My Sparkz shows it: open or closed, and how many claims it has.
// "unknown" when the Base read failed or was not made: never a guessed state.
export type BountyOpenState = "open" | "closed" | "unknown";
export type MyBounty = {
  state: BountyOpenState;
  claims: number | null; // null when the chain read failed
  poidhId: string; // the id poidh.xyz shows in its URL, not the on-chain id
  url: string;
};

export type MySparkHearth = HearthRef & { logo: string | null };

export type MySpark = {
  key: string;
  kind: MySparkKind;
  role: MySparkRole;
  title: string;
  hearth: MySparkHearth;
  at: string;
  status?: SparkStatus | null; // a sparks row's own status
  boosts?: number; // a boost row: how many boost rows this person has on the Hearth
  bounty?: MyBounty;
};

// The live state of one bounty, read from Base by the route (lib/poidh/client.ts).
export type BountyChainSummary = { name: string; status: BountyStatus; claims: number };

const SPARK_KINDS = new Set(["moment", "token", "nft", "bounty", "event"]);
const SPARK_STATUSES = new Set(["planned", "live", "ended", "cancelled"]);

function ref(h: HearthRow): MySparkHearth {
  return { slug: h.slug, name: h.name, href: `/c/${h.slug}`, logo: hearthLogo(h) };
}

/**
 * poidh's five states folded to the two a list needs. A vote in progress or waiting to be
 * resolved is still open (no claim accepted yet); accepted and cancelled are closed.
 * No chain read means unknown, never open.
 */
export function bountyOpenState(status: BountyStatus | null | undefined): BountyOpenState {
  if (status === "open" || status === "voting" || status === "vote_ended") return "open";
  if (status === "accepted" || status === "cancelled") return "closed";
  return "unknown";
}

/** Every Spark the person owns, newest first, each with its Hearth. Boosts are one row per Hearth. */
export function assembleMySparkz(input: {
  owned: HearthRow[];
  sparks: { id: string; hearth_id: string; kind: string; title: string; status?: string; created_at: string }[];
  bounties: {
    id: string;
    hearth_id: string;
    bounty_id: string | number;
    created_at: string;
    chain?: BountyChainSummary | null;
  }[];
  boosts: { hearth_id: string; created_at: string }[];
  hearths: HearthRow[];
}): MySpark[] {
  const byId = new Map(input.hearths.map((h) => [h.id, h]));
  for (const h of input.owned) byId.set(h.id, h);
  const out: MySpark[] = [];

  for (const s of input.sparks) {
    const h = byId.get(s.hearth_id);
    if (!h || !SPARK_KINDS.has(s.kind)) continue;
    const status = s.status && SPARK_STATUSES.has(s.status) ? (s.status as SparkStatus) : null;
    out.push({ key: `spark:${s.id}`, kind: s.kind as MySparkKind, role: "started", title: s.title, hearth: ref(h), at: s.created_at, status });
  }

  const seenBounty = new Set<string>();
  for (const b of input.bounties) {
    const h = byId.get(b.hearth_id);
    if (!h || seenBounty.has(b.id)) continue;
    seenBounty.add(b.id);
    const poidhId = poidhUrlId(b.bounty_id);
    const chain = b.chain ?? null;
    out.push({
      key: `bounty:${b.id}`,
      kind: "bounty",
      role: "posted",
      title: chain?.name.trim() || `poidh bounty #${poidhId}`,
      hearth: ref(h),
      at: b.created_at,
      bounty: { state: bountyOpenState(chain?.status), claims: chain ? chain.claims : null, poidhId, url: poidhBountyUrl(b.bounty_id) },
    });
  }

  for (const h of input.owned) {
    if (!readTokenSpark(h.slug, h.metadata)) continue;
    out.push({ key: `token:${h.id}`, kind: "token", role: "launched", title: `${h.name} collectible`, hearth: ref(h), at: h.created_at ?? "" });
  }

  // Boosts grouped by Hearth: one row each, with how many boost rows and the newest date.
  // The database allows one boost per person per Hearth (migration 0007), so the count is
  // 1 today; grouping keeps the row honest if that ever changes.
  const boosted = new Map<string, { at: string; n: number }>();
  for (const b of input.boosts) {
    const cur = boosted.get(b.hearth_id);
    if (!cur) boosted.set(b.hearth_id, { at: b.created_at, n: 1 });
    else boosted.set(b.hearth_id, { at: b.created_at > cur.at ? b.created_at : cur.at, n: cur.n + 1 });
  }
  for (const [id, g] of boosted) {
    const h = byId.get(id);
    if (!h) continue;
    out.push({ key: `boost:${id}`, kind: "boost", role: "boosted", title: h.name, hearth: ref(h), at: g.at, boosts: g.n });
  }

  return out.sort(newestFirst);
}

function newestFirst(a: MySpark, b: MySpark): number {
  return a.at < b.at ? 1 : a.at > b.at ? -1 : 0;
}
