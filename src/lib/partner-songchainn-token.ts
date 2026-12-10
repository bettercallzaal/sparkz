import { createPublicClient, getAddress, http, isAddress, parseAbi, type Address } from "viem";
import { base } from "viem/chains";
import { z } from "zod";
import { CLANKER_V5_FACTORY_BASE } from "@/lib/empire/launch-summary";

// SONGCHAINN attaches an artist token it launched on Clanker V5 to that artist's Hearth
// (IMan, 10 Dec 2026: artist tokens launch on Clanker on SONGCHAINN's terms, so the artist
// keeps the most, and show on the artist's Hearth under the SONGCHAINN Hearth).
//
// Nothing launches here and no money moves: this only records which token is the Hearth's.
// The partner token cannot point a Hearth at any coin it likes. Base must confirm:
//   - the token is a Clanker V5 launch (factory.isLaunchToken), and
//   - its current creator is the Hearth's own owner_wallet (factory.currentCreatorOf),
// so the token belongs to the same wallet that owns the Hearth.

export const partnerTokenSchema = z
  .object({
    artist_id: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/),
    token_address: z
      .string()
      .refine((v) => isAddress(v, { strict: false }), "not an address")
      .transform((v) => getAddress(v)),
  })
  .strict();

const factoryAbi = parseAbi([
  "function isLaunchToken(address token) view returns (bool)",
  "function currentCreatorOf(address token) view returns (address)",
]);

export interface LaunchFacts {
  isLaunch: boolean;
  creator: Address | null;
}

export type ReadLaunch = (token: Address) => Promise<LaunchFacts>;

export const readLaunchFromBase: ReadLaunch = async (token) => {
  const client = createPublicClient({ chain: base, transport: http() });
  const isLaunch = await client.readContract({
    address: CLANKER_V5_FACTORY_BASE as Address,
    abi: factoryAbi,
    functionName: "isLaunchToken",
    args: [token],
  });
  if (!isLaunch) return { isLaunch: false, creator: null };
  const creator = await client.readContract({
    address: CLANKER_V5_FACTORY_BASE as Address,
    abi: factoryAbi,
    functionName: "currentCreatorOf",
    args: [token],
  });
  return { isLaunch: true, creator };
};

/** Why this token may not be attached to a Hearth owned by `ownerWallet`. Null = it may. */
export function tokenAttachProblem(facts: LaunchFacts, ownerWallet: string | null | undefined): string | null {
  if (!ownerWallet) return "The Hearth has no owner wallet, so no token can be checked against it.";
  if (!facts.isLaunch) return "That address is not a Clanker V5 token.";
  if (!facts.creator || facts.creator.toLowerCase() !== ownerWallet.toLowerCase()) {
    return "That token's creator is not the wallet that owns this Hearth.";
  }
  return null;
}
