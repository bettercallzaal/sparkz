"use client";

import { useViewer } from "@/lib/view-as";
import { SetupZaoButton } from "@/app/_components/AdminSetup";
import { ViewAsSwitcher } from "@/app/_components/ViewAs";

export default function AdminTools() {
  const viewer = useViewer();

  if (!viewer.ready) return null;
  if (!viewer.realAdmin) return <p className="text-sm text-muted">Admins only.</p>;

  return (
    <section className="glass mt-6 rounded-lg p-4">
      <h2 className="mb-2 text-lg font-semibold">Tools</h2>
      <ViewAsSwitcher />
      {viewer.admin && (
        <details className="mt-1 rounded-md px-3 pb-2 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center text-muted">
            One-time setup
          </summary>
          <div className="-mx-3">
            <SetupZaoButton />
          </div>
        </details>
      )}
    </section>
  );
}
