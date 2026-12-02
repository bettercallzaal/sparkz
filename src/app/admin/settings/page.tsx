import Link from "next/link";
import AdminSettingsPanel from "@/app/_components/AdminSettingsPanel";

export const dynamic = "force-dynamic";
export default function AdminSettingsPage() {
  return <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
    <Link href="/admin" className="text-sm text-muted hover:text-foreground">&larr; Admin</Link>
    <h1 className="my-5 text-2xl font-bold tracking-tight">Public settings</h1>
    <AdminSettingsPanel />
  </main>;
}
