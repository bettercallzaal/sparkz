import type { Metadata } from "next";
import { isDotSlug, metaButton } from "@/lib/hearth-media-meta";
import { isPublicReview } from "@/lib/sanitize";

export interface MetadataHearth {
  name: string;
  bio: string | null;
  metadata: unknown;
}

/**
 * Share metadata for a Hearth page. Fails closed: no Hearth, a Hearth the page gate hides from the
 * viewer (owner-blocked, or a failed block read), a pending or rejected Hearth (a link preview is
 * public, whoever asks, owner and admin included) and a dot slug all get the bare title: no name,
 * bio, image or button.
 */
export function buildHearthMetadata(
  hearth: MetadataHearth | null,
  visible: boolean,
  slug: string,
  play: number | null,
  origin: string,
): Metadata {
  if (!hearth || !visible || isDotSlug(slug) || !isPublicReview(hearth.metadata)) {
    return { title: "Hearth" };
  }
  const { buttonTitle, launchPath } = metaButton({ slug, name: hearth.name, metadata: hearth.metadata, play });
  const desc = hearth.bio ?? "A Sparkz Hearth - back the work, show up.";
  const image = `${origin}/api/og?slug=${encodeURIComponent(slug)}`;
  const embed = JSON.stringify({
    version: "1",
    imageUrl: image,
    button: {
      title: buttonTitle,
      action: {
        type: "launch_miniapp",
        name: "Sparkz",
        url: `${origin}${launchPath}`,
        splashImageUrl: `${origin}/api/icon`,
        splashBackgroundColor: "#0a0a0a",
      },
    },
  });
  return {
    title: hearth.name,
    description: desc,
    openGraph: {
      title: `${hearth.name} - Sparkz`,
      description: desc,
      type: "website",
      images: [{ url: image, width: 1200, height: 800 }],
    },
    twitter: { card: "summary_large_image", title: `${hearth.name} - Sparkz`, description: desc, images: [image] },
    other: { "fc:miniapp": embed, "fc:frame": embed },
  };
}
