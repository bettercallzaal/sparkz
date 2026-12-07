import Link from "next/link";
import { notFound } from "next/navigation";
import { getServiceClient } from "@/lib/supabase/server";
import VisibilitySettings from "@/app/_components/VisibilitySettings";
import LinkFarcasterForm, { type FarcasterLink } from "@/app/_components/LinkFarcasterForm";
import LinkEmpireForm from "@/app/_components/LinkEmpireForm";
import EditHearthForm, { type HearthDetails } from "@/app/_components/EditHearthForm";
import SleepHearthButton from "@/app/_components/SleepHearthButton";
import OwnerBackers from "@/app/_components/OwnerBackers";
import SharePreview from "@/app/_components/SharePreview";
import { readContext } from "@/lib/hearth-context";
import SparksPanel from "@/app/_components/SparksPanel";
import { cookies } from "next/headers";
import { readSessionClaims, SESSION_COOKIE } from "@/lib/session";
import { isAdminAddress, isAdminFid } from "@/lib/admin-identities";
import { canViewHearth } from "@/lib/hearth-visibility";
import { canManageHearth } from "@/lib/can-manage";

export const dynamic = "force-dynamic";

// Owner settings for a Hearth: control which integrations show on the public page.
// Hidden Hearths are gated on the server. Settings forms are rendered only for an
// authenticated owner or admin, so owner_wallet never reaches an unrelated viewer.
export default async function HearthSettingsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = getServiceClient();
  const { data } = await supabase
    .from("hearths")
    .select("id, slug, name, bio, status, owner_fid, owner_wallet, metadata, economic_config")
    .eq("slug", slug)
    .maybeSingle();
  if (!data) notFound();
  const jar = await cookies();
  const viewer = readSessionClaims(jar.get(SESSION_COOKIE)?.value);
  const admin = isAdminFid(viewer?.fid) || isAdminAddress(viewer?.address);
  if (!canViewHearth(data.metadata, data.owner_fid, viewer, admin, data.owner_wallet)) notFound();
  const canManage = canManageHearth(
    { fid: viewer?.fid ?? null, address: viewer?.address ?? null, admin },
    data.owner_fid,
    data.owner_wallet,
  );
  // Only the two empire fields reach the client form, not the whole economic_config.
  const econ = (data.economic_config ?? {}) as {
    empire_id?: string | null;
    empire_address?: string | null;
  };

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-12">
      <Link href={`/c/${data.slug}`} className="text-sm text-muted hover:text-foreground">
        &lt;- {data.name}
      </Link>
      <h1 className="mt-4 text-2xl font-bold tracking-tight">Manage {data.name}</h1>
      {canManage ? (
      <>
        <p className="mt-2 text-sm text-muted">
          Choose which integrations show on {data.name}&apos;s public page. Toggle one to
          Hidden and it disappears from the Hearth; toggle it Visible to bring it back.
        </p>
        <div className="mt-6">
          <SparksPanel slug={data.slug} hearthId={data.id} manage />
        </div>
        <EditHearthForm
          hearthId={data.id}
          ownerFid={data.owner_fid ?? null} ownerWallet={data.owner_wallet ?? null}
          current={{ name: data.name, bio: data.bio ?? null, ...pickDetails(data.metadata) }}
        />
        <div className="mt-6">
          <VisibilitySettings hearthId={data.id} slug={data.slug} name={data.name} />
        </div>
        <LinkFarcasterForm
          hearthId={data.id}
          current={((data.metadata ?? {}) as { farcaster?: FarcasterLink }).farcaster ?? null}
        />
        <LinkEmpireForm
          hearthId={data.id}
          current={{ empire_id: econ.empire_id ?? null, empire_address: econ.empire_address ?? null }}
        />
        <SharePreview
          slug={data.slug}
          name={data.name}
          ownerFid={data.owner_fid ?? null} ownerWallet={data.owner_wallet ?? null}
          channel={((data.metadata ?? {}) as { farcaster?: { channel?: string | null } }).farcaster?.channel ?? null}
        />
        <OwnerBackers hearthId={data.id} ownerFid={data.owner_fid ?? null} ownerWallet={data.owner_wallet ?? null} />
        <SleepHearthButton hearthId={data.id} ownerFid={data.owner_fid ?? null} ownerWallet={data.owner_wallet ?? null} status={data.status} />
      </>
      ) : (
        <div className="glass mt-6 p-4 text-sm">
          <p>Only {data.name}&apos;s owner can manage it.</p>
          <p className="mt-2 text-muted">
            {!viewer ? (
              <>If this is your Hearth, <Link href="/profile" className="underline">sign in</Link> first. </>
            ) : (
              <>You are signed in, but this Hearth belongs to someone else. </>
            )}
            <Link href={`/c/${data.slug}`} className="underline">Back to {data.name}</Link>
          </p>
        </div>
      )}
    </main>
  );
}

// Only the editable display fields go to the client form.
function pickDetails(metadata: unknown): Omit<HearthDetails, "name" | "bio"> {
  const m = (metadata ?? {}) as Record<string, unknown>;
  return {
    about: typeof m.about === "string" ? m.about : undefined,
    image: typeof m.image === "string" ? m.image : undefined,
    tags: Array.isArray(m.tags) ? m.tags.filter((t): t is string => typeof t === "string") : undefined,
    links: m.links && typeof m.links === "object" ? (m.links as HearthDetails["links"]) : undefined,
    media: Array.isArray(m.media)
      ? m.media.map((x) => (x && typeof x === "object" ? (x as { url?: unknown }).url : null)).filter((u): u is string => typeof u === "string")
      : undefined,
    ...readContext(m),
  };
}
