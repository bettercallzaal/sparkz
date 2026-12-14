import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/lib/session";
import { ADMIN_SIGN_IN_PATH, adminGateForCookie } from "@/lib/admin-gate";

// Every /admin page is checked on the server before it renders (src/proxy.ts checks
// first; this is the same gate again, so a page never depends on the proxy alone).
// Signed out -> sign in; signed in but not an admin -> 404.
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [jar, h] = await Promise.all([cookies(), headers()]);
  const gate = adminGateForCookie(jar.get(SESSION_COOKIE)?.value, h.get("sec-fetch-site"));
  if (gate === "signed-out") redirect(`${ADMIN_SIGN_IN_PATH}?next=/admin`);
  if (gate === "not-admin") notFound();
  return children;
}
