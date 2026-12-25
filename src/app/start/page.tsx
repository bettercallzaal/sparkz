import Link from "next/link";
import Flame from "@/app/_components/Flame";
import StartForm from "@/app/_components/StartForm";
import JoinForm from "@/app/_components/JoinForm";
import { cookies } from "next/headers";
import { readSessionClaims, SESSION_COOKIE } from "@/lib/session";
import { isAdminAddress, isAdminFid } from "@/lib/admin-identities";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "New Hearth",
  description: "Hearths are for ZAO projects and open by invitation. Join The ZAO, then propose yours. No wallet needed.",
  openGraph: {
    title: "New Hearth",
    description: "Hearths open by invitation while Sparkz is in alpha. Ask for one here.",
    images: [{ url: "/api/og?title=New%20Hearth&subtitle=Hearths%20open%20by%20invitation%20during%20the%20alpha.", width: 1200, height: 800 }],
  },
};

export default async function StartPage() {
  const jar = await cookies();
  const claims = readSessionClaims(jar.get(SESSION_COOKIE)?.value);
  const admin = isAdminFid(claims?.fid) || isAdminAddress(claims?.address);
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 py-8 sm:py-12">
      <div className="mb-6 flex items-center gap-3">
        <Flame className="h-9 w-9 flame-live" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">New Hearth</h1>
          <p className="text-sm text-muted">A home for your project. No wallet needed.</p>
        </div>
      </div>

      {admin ? (
        <div className="card-solid p-5">
          <StartForm />
        </div>
      ) : (
        <div className="card-solid p-5">
          <p className="mb-3 text-sm">
            Hearths open by invitation for now. Join the waitlist and we will reach out.
          </p>
          <JoinForm interest="hearth" />
        </div>
      )}

      <p className="mt-4 text-center text-xs text-muted">
        {/* Zaal, 2026-11-19: opening a Hearth is allowlist-only for now (#408). Say so,
            instead of promising every visitor a Hearth in a minute. */}
        Sparkz is The ZAO&apos;s home for ZAO projects. Hearths are created by admins. To propose a
        project,{" "}
        <Link href="/support" className="text-accent-3 hover:underline">
          contact The ZAO
        </Link>
        . Every show, drop or gathering after that is a Spark that grows it. The code is open, so any
        other collective can fork it for their own.
      </p>
    </main>
  );
}
