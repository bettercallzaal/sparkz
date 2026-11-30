import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { NextRequest } from "next/server";
import { isAdminSession } from "@/lib/auth";
import { AdminSettings } from "./settings-client";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const request = new NextRequest("http://localhost/settings/admin", {
    headers: await headers(),
  });
  if (!isAdminSession(request)) notFound();

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/profile" className="text-sm text-muted hover:text-foreground">
          &larr; Me
        </Link>
        <Link href="/admin" className="text-sm text-muted hover:text-foreground">
          Admin dashboard &rsaquo;
        </Link>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Admin settings</h1>
      <p className="mt-1 text-sm text-muted">Admin tools and read-only diagnostics.</p>
      <AdminSettings />
    </main>
  );
}
