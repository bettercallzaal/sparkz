import type { Metadata } from "next";
import { getServiceClient } from "@/lib/supabase/server";
import type { Hearth } from "@/lib/supabase/types";
import type { SessionClaims } from "@/lib/session";
import { canonicalOrigin } from "@/lib/origin";
import { loadVisibleHearth } from "@/lib/visible-hearth";

// What a Hearth shows outside its page body: the head tags (title, description, Open
// Graph, the Farcaster embed) and the share image card. Both read through
// loadVisibleHearth, so they show a Hearth to exactly the viewers its page shows it to.
// A Hearth this viewer may not see gets the generic fallback, the same as an unknown slug.

export const FALLBACK_METADATA: Metadata = { title: "Hearth" };

export async function hearthMetadata(slug: string, viewer: SessionClaims | null): Promise<Metadata> {
  try {
    const c = await loadVisibleHearth<Pick<Hearth, "name" | "bio">>({ slug }, "name, bio", viewer);
    if (!c) return FALLBACK_METADATA;
    const desc = c.bio ?? "A Sparkz Hearth - back the work, show up.";
    const origin = canonicalOrigin();
    const image = `${origin}/api/og?slug=${encodeURIComponent(slug)}`;
    const embed = JSON.stringify({
      version: "1",
      imageUrl: image,
      button: {
        title: `Open ${c.name}`,
        action: {
          type: "launch_miniapp",
          name: "Sparkz",
          url: `${origin}/c/${slug}`,
          splashImageUrl: `${origin}/api/icon`,
          splashBackgroundColor: "#0a0a0a",
        },
      },
    });
    return {
      title: c.name,
      description: desc,
      openGraph: {
        title: `${c.name} - Sparkz`,
        description: desc,
        type: "website",
        images: [{ url: image, width: 1200, height: 800 }],
      },
      twitter: { card: "summary_large_image", title: `${c.name} - Sparkz`, description: desc, images: [image] },
      other: { "fc:miniapp": embed, "fc:frame": embed },
    };
  } catch {
    return FALLBACK_METADATA;
  }
}

export interface HearthCard {
  name: string;
  type: string;
  status: string;
  bio: string | null;
  fcLabel: string | null;
  backers: number;
  boosts: number;
}

// The data for the share image. Null means "draw the generic card". Errors are thrown so
// the route can log them before falling back.
export async function hearthCard(slug: string, viewer: SessionClaims | null): Promise<HearthCard | null> {
  const c = await loadVisibleHearth<Pick<Hearth, "id" | "name" | "type" | "status" | "bio">>(
    { slug },
    "id, name, type, status, bio, metadata",
    viewer,
  );
  if (!c) return null;
  const supabase = getServiceClient();
  const [{ count: backers }, { data: boostRows }] = await Promise.all([
    supabase.from("hearth_backers").select("id", { count: "exact", head: true }).eq("hearth_id", c.id),
    supabase.from("hearth_backers").select("id").eq("hearth_id", c.id).eq("kind", "boost"),
  ]);
  const meta = (c.metadata ?? {}) as Record<string, unknown>;
  const fc = meta.farcaster as { channel?: string; username?: string } | undefined;
  return {
    name: c.name,
    type: c.type,
    status: c.status,
    bio: c.bio,
    fcLabel: fc?.channel ? `/${fc.channel}` : fc?.username ? `@${fc.username}` : null,
    backers: backers ?? 0,
    boosts: (boostRows as unknown[] | null)?.length ?? 0,
  };
}
