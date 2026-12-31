import type { Metadata } from "next";
import { canonicalOrigin } from "@/lib/origin";

const image = `${canonicalOrigin()}/api/og?title=Listen%20on%20Sparkz&subtitle=Songs%20from%20artists%20with%20a%20Hearth.`;

export const metadata: Metadata = {
  title: "Listen on Sparkz",
  description: "Play songs from the artists with a Hearth on Sparkz.",
  openGraph: {
    title: "Listen on Sparkz",
    description: "Play songs from the artists with a Hearth on Sparkz.",
    images: [{ url: image, width: 1200, height: 800 }],
  },
  twitter: { card: "summary_large_image", images: [image] },
};

export default function ListenLayout({ children }: { children: React.ReactNode }) {
  return children;
}
