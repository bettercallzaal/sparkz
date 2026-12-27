import type { Metadata } from "next";
import { DISCORD_ID, LINK_CODE } from "@/lib/discord-link";
import HearthDrift from "@/app/_components/HearthDrift";
import DiscordLink from "./DiscordLink";
import "../../pages.css";

export const metadata: Metadata = {
  title: "Link Discord",
  description: "Show which Ethereum wallet is yours to get your ZAO hat roles in Discord.",
  robots: { index: false, follow: false },
};

// /link/discord?d=<discord id>&n=<code>, opened from the PlugZ /hats command.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const d = typeof sp.d === "string" ? sp.d : "";
  const n = typeof sp.n === "string" ? sp.n : "";
  const valid = DISCORD_ID.test(d) && LINK_CODE.test(n);

  return (
    <main className="pg pg-split">
      <div className="pg-words">
        <h1>Link your Discord</h1>
        {valid ? (
          <DiscordLink discordId={d} code={n} />
        ) : (
          <p className="pg-lead">This link is incomplete. Go back to Discord and use /hats again.</p>
        )}
      </div>
      <HearthDrift />
    </main>
  );
}
