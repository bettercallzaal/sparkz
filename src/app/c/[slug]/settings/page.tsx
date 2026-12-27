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
import SettingsTabs, { type SettingsPane } from "@/app/_components/SettingsTabs";
import SettingsHero from "@/app/_components/SettingsHero";
import { hearthLogo } from "@/lib/hearth-logo";
import { cookies } from "next/headers";
import { readSessionClaims, SESSION_COOKIE } from "@/lib/session";
import { isAdminAddress, isAdminFid } from "@/lib/admin-identities";
import { canViewHearth } from "@/lib/hearth-visibility";
import { canManageHearth } from "@/lib/can-manage";

export const dynamic = "force-dynamic";

// Owner settings for a Hearth, one tab per type of setting.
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

  const picture = hearthLogo(data);
  const back = <Link href={`/c/${data.slug}`} className="set-btn">See the page</Link>;

  if (!canManage) {
    return (
      <main className="set mx-auto w-full max-w-5xl flex-1 px-4 pb-20">
        <SettingsHero picture={picture} name={data.name} line={`Only ${data.name}'s owner can manage it.`}>
          {!viewer && <Link href="/profile" className="btn-spark set-main inline-flex items-center">Sign in</Link>}
          {back}
        </SettingsHero>
        <p className="text-muted">
          {viewer ? "You are signed in, but this Hearth belongs to someone else." : "If this is your Hearth, sign in first."}
        </p>
      </main>
    );
  }

  const channel = ((data.metadata ?? {}) as { farcaster?: FarcasterLink }).farcaster?.channel ?? null;
  const owner = { ownerFid: data.owner_fid ?? null, ownerWallet: data.owner_wallet ?? null };
  const panes: SettingsPane[] = [
    {
      id: "page",
      label: "Page",
      hint: "Name, picture and links",
      icon: "page",
      content: (
        <EditHearthForm
          hearthId={data.id}
          {...owner}
          picture={picture}
          current={{ name: data.name, bio: data.bio ?? null, ...pickDetails(data.metadata) }}
        />
      ),
    },
    {
      id: "sparks",
      label: "Sparks",
      hint: "Shows, drops and launches",
      icon: "spark",
      content: <SparksPanel slug={data.slug} hearthId={data.id} manage />,
    },
    {
      id: "show",
      label: "Show",
      hint: "What visitors can see",
      icon: "eye",
      content: <VisibilitySettings hearthId={data.id} slug={data.slug} name={data.name} />,
    },
    {
      id: "share",
      label: "Share",
      hint: "Your link and its card",
      icon: "share",
      content: <SharePreview slug={data.slug} name={data.name} {...owner} channel={channel} />,
    },
    {
      id: "backers",
      label: "Backers",
      hint: "Who is behind you",
      icon: "backers",
      content: <OwnerBackers hearthId={data.id} {...owner} />,
    },
    {
      id: "more",
      label: "More",
      hint: admin ? "Connections and sleep" : "Put it to sleep",
      icon: "more",
      content: (
        <>
          <LinkFarcasterForm
            hearthId={data.id}
            current={((data.metadata ?? {}) as { farcaster?: FarcasterLink }).farcaster ?? null}
          />
          <LinkEmpireForm
            hearthId={data.id}
            current={{ empire_id: econ.empire_id ?? null, empire_address: econ.empire_address ?? null }}
          />
          <SleepHearthButton hearthId={data.id} {...owner} status={data.status} />
        </>
      ),
    },
  ];

  return (
    <main className="set mx-auto w-full max-w-5xl flex-1 px-4 pb-20">
      <SettingsHero picture={picture} name={data.name} line="Settings for this Hearth">{back}</SettingsHero>
      <SettingsTabs label={`Settings for ${data.name}`} panes={panes} />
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
