import Link from "next/link";
import AdminTools from "@/app/_components/AdminTools";
import { ADMIN_LINKS } from "@/lib/admin-links";

export const dynamic = "force-dynamic";

export default function AdminPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-foreground">
          &larr; Hearths
        </Link>
      </div>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Admin</h1>
      <ul className="space-y-2">
        {ADMIN_LINKS.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="glass glass-hover block min-h-11 p-4">
              <div className="text-sm font-medium">{l.label}</div>
              <div className="text-xs text-muted">{l.desc}</div>
            </Link>
          </li>
        ))}
      </ul>
      <AdminTools />
    </main>
  );
}
