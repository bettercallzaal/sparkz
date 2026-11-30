"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SetupZaoButton } from "@/app/_components/AdminSetup";
import { ViewAsSwitcher } from "@/app/_components/ViewAs";
import { isNativeAndroid, isNativeIos } from "@/lib/native";
import { currentAccountId, currentAddress, currentFid, signInOptions } from "@/lib/auth-session-client";
import pkg from "../../../../package.json";

const ADMIN_LINKS = [
  { href: "/admin", label: "Admin dashboard" },
  { href: "/admin/pending", label: "Pending approvals" },
  { href: "/admin/team", label: "Team applications" },
  { href: "/admin/new", label: "New Hearth (operator)" },
  { href: "/admin/add-repo", label: "Add a repo Hearth" },
  { href: "/admin/empire", label: "Empire tools" },
];

type Diagnostic = { session: string; fid: string; platform: string; version: string };

export function AdminSettings() {
  const [diagnostic, setDiagnostic] = useState<Diagnostic>({
    session: "Checking...",
    fid: "Checking...",
    platform: "Checking...",
    version: appVersionLabel(),
  });

  useEffect(() => {
    let alive = true;
    Promise.all([currentFid(), currentAddress(), currentAccountId(), signInOptions()]).then(
      ([fid, address, accountId, options]) => {
        if (!alive) return;
        const linkedProvider = options.linked[0]?.provider.toLowerCase();
        const kind = fid !== null
          ? "Farcaster"
          : address
            ? "Wallet"
            : accountId
              ? linkedProvider === "apple" ? "Apple" : linkedProvider === "github" ? "GitHub" : linkedProvider === "email" ? "Email" : linkedProvider === "google" ? "Google" : "Sparkz account"
              : "Signed out";
        setDiagnostic({
          session: kind,
          fid: fid === null ? "None" : String(fid),
          platform: isNativeIos() ? "iOS app" : isNativeAndroid() ? "Android app" : "Web",
          version: appVersionLabel(),
        });
      },
    ).catch(() => {
      if (alive) setDiagnostic((current) => ({ ...current, session: "Unavailable", fid: "Unavailable" }));
    });
    return () => { alive = false; };
  }, []);

  return (
    <div className="space-y-4 pb-8">
      <section className="glass mt-6 rounded-lg p-2">
        <SectionHeading>Admin tools</SectionHeading>
        <ul>
          {ADMIN_LINKS.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="flex min-h-11 items-center justify-between rounded-md px-3 text-sm active:bg-white/10">
                {item.label}<span aria-hidden className="text-muted">&rsaquo;</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="glass rounded-lg p-2">
        <SectionHeading>Setup</SectionHeading>
        <SetupZaoButton />
      </section>

      <section className="glass rounded-lg p-2">
        <SectionHeading>View as</SectionHeading>
        <ViewAsSwitcher />
      </section>

      <section className="glass rounded-lg p-2">
        <SectionHeading>Diagnostics</SectionHeading>
        <div className="px-3 pb-2">
          <DiagnosticRow label="Session" value={diagnostic.session} />
          <DiagnosticRow label="FID" value={diagnostic.fid} />
          <DiagnosticRow label="Platform" value={diagnostic.platform} />
          <DiagnosticRow label="App version" value={diagnostic.version} />
          <Link href="/api/hypersnap/health" className="flex min-h-11 items-center justify-between border-t border-border/60 text-sm active:bg-white/10">
            Hypersnap health<span aria-hidden className="text-muted">&rsaquo;</span>
          </Link>
        </div>
      </section>
    </div>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="px-3 pt-2 pb-1 text-xs font-medium uppercase tracking-wide text-muted">{children}</h2>;
}

function DiagnosticRow({ label, value }: { label: string; value: string }) {
  return <div className="flex min-h-11 items-center justify-between gap-3 border-b border-border/60 text-sm last:border-0">
    <span>{label}</span><span className="truncate font-mono text-xs text-muted">{value}</span>
  </div>;
}

function appVersionLabel(): string {
  const sha = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA;
  return sha ? `${pkg.version} (${sha.slice(0, 7)})` : pkg.version;
}
