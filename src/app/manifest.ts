import type { MetadataRoute } from "next";

// Web app manifest, served at /manifest.webmanifest and linked from every page by Next.
// Colors match the root layout's themeColor. Icons are resized copies of the brand logo.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sparkz",
    short_name: "Sparkz",
    description: "Every Sparkz project is a Hearth. Every show, drop and launch is a Spark that grows it.",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0908",
    theme_color: "#0a0908",
    icons: [
      { src: "/brand/sparkz-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/sparkz-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
