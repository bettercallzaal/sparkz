// Hand-written DB types mirroring supabase/migrations/0001_hearth_foundation.sql.
// Regenerate from Supabase (`generate_typescript_types`) once the project exists;
// until then this keeps the app type-safe against the known schema.

export type HearthType = "creator" | "culture" | "oss" | "meme";
export type HearthStatus = "spark" | "tokenized" | "dormant";
export type BackerKind = "wallet" | "fid" | "user";
export type BackingKind = "collectable" | "backing" | "boost";
export type SignalStatus =
  | "flagged"
  | "drafted"
  | "approved"
  | "published"
  | "rejected";

export interface Hearth {
  id: string;
  slug: string;
  type: HearthType;
  name: string;
  bio: string | null;
  owner_wallet: string | null;
  owner_fid: number | null;
  /** A parent Hearth (migration 0020), e.g. an artist Hearth under songchainn. */
  parent_hearth_id?: string | null;
  /** Lifecycle state (migration 0021); absent before it runs. */
  lifecycle?: "draft" | "proposed" | "approved" | "not_passed" | "withdrawn";
  status: HearthStatus;
  economic_config: Record<string, unknown>;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface HearthBacker {
  id: string;
  hearth_id: string;
  backer_kind: BackerKind;
  backer_id: string;
  kind: BackingKind;
  amount_or_qty: number;
  unit: string | null;
  provider: string;
  provider_ref: string | null;
  chain: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface Signal {
  id: string;
  hearth_id: string;
  source: string;
  source_meta: Record<string, unknown>;
  text: string;
  why_it_matched: string | null;
  status: SignalStatus;
  flagged_by: string | null;
  approver: string | null;
  approved_via: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SignalDraft {
  id: string;
  signal_id: string;
  hearth_id: string;
  model: string | null;
  prompt_version: string | null;
  draft_text: string;
  rank: number | null;
  chosen: boolean;
  approver: string | null;
  reject_reason: string | null;
  created_at: string;
}

export interface MemeReceipt {
  id: string;
  hearth_id: string;
  signal_id: string | null;
  chosen_draft_id: string | null;
  why_it_matched: string | null;
  creator: string | null;
  approver: string | null;
  source_assets: unknown[];
  parent_meme_id: string | null;
  versions: unknown[];
  remixes: unknown[];
  contributors: unknown[];
  reach: number;
  referrals: number;
  backing_generated: number;
  rewards: Record<string, unknown>;
  lessons: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

// A Spark: an event on a Hearth (migration 0008).
export type SparkKind = "moment" | "token" | "nft" | "bounty" | "event";
export type SparkStatus = "planned" | "live" | "ended" | "cancelled";

export interface Spark {
  id: string;
  hearth_id: string;
  kind: SparkKind;
  title: string;
  body: string | null;
  status: SparkStatus;
  goal_metric: "backers" | "boosts" | null;
  goal_target: number | null;
  starts_at: string | null;
  ends_at: string | null;
  link: string | null;
  chain_ref: { chain_id?: number; contract?: string; tx?: string };
  created_by_fid: number | null;
  created_at: string;
  updated_at: string;
}
