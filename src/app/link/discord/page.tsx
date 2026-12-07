import type { Metadata } from "next";
import { DISCORD_ID, LINK_CODE } from "@/lib/discord-link";
import DiscordLink from "./DiscordLink";

export const metadata: Metadata = {
  title: "Link Discord - Sparkz",
  description: "Prove your wallet to get your ZAO hat roles in Discord.",
  robots: { index: false, follow: false },
};

// /link/discord?d=<discord id>&n=<code>, opened from the PlugZ "Verify my hats" button.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const d = typeof sp.d === "string" ? sp.d : "";
  const n = typeof sp.n === "string" ? sp.n : "";
  const valid = DISCORD_ID.test(d) && LINK_CODE.test(n);

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <h1 className="mb-2 text-xl font-semibold">Link your Discord</h1>
      {valid ? (
        <DiscordLink discordId={d} code={n} />
      ) : (
        <p className="text-sm text-muted">
          This link is incomplete. Go back to Discord and press Verify my hats again.
        </p>
      )}
    </main>
  );
}
