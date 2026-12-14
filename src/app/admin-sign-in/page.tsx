"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AdminSignIn from "@/app/_components/AdminSignIn";
import { currentAdmin } from "@/lib/auth-session-client";
import { safeReturnPath } from "@/lib/return-path";

// Where src/proxy.ts sends a signed-out visitor who opens an /admin page. Holds no admin
// data: it is the sign-in panel only, and the server checks the session again on return.
function AdminSignInInner() {
  const router = useRouter();
  const params = useSearchParams();
  const raw = safeReturnPath(params.get("next"));
  const next = raw && (raw === "/admin" || raw.startsWith("/admin/")) ? raw : "/admin";

  useEffect(() => {
    currentAdmin().then((admin) => {
      if (admin) router.replace(next);
    });
  }, [next, router]);

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-16">
      <h1 className="mb-4 text-xl font-bold">Admin sign-in</h1>
      <AdminSignIn onSignedIn={() => router.replace(next)} />
    </main>
  );
}

export default function AdminSignInPage() {
  return (
    <Suspense fallback={null}>
      <AdminSignInInner />
    </Suspense>
  );
}
