import Link from "next/link";
import HearthDrift from "@/app/_components/HearthDrift";
import StartForm from "@/app/_components/StartForm";
import { cookies } from "next/headers";
import { readSessionClaims, SESSION_COOKIE } from "@/lib/session";
import { isAdminAddress, isAdminFid } from "@/lib/admin-identities";
import "../pages.css";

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
    <main className="pg pg-split">
      <div className="pg-words">
        <h1>New Hearth</h1>
        <p className="pg-lead">A home for your project. No wallet needed.</p>
        {admin && <StartForm />}
        <p className={admin ? "pg-small" : "pg-lead"}>
          {/* Zaal, 2026-11-19: opening a Hearth is allowlist-only for now (#408). Say so,
              instead of promising every visitor a Hearth in a minute. */}
          Sparkz is The ZAO&apos;s home for ZAO projects. Hearths are created by admins.
        </p>
        <Link href="/support" className={admin ? "pg-btn mt-5" : "btn-spark mt-7"}>
          Propose a project
        </Link>
        <p className="pg-small">
          Every show, drop or gathering after that is a Spark that grows it. The code is open, so any
          other collective can fork it for their own.
        </p>
      </div>
      <HearthDrift />
    </main>
  );
}
