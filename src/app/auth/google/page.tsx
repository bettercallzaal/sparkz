import type { Metadata } from "next";
import GoogleReturn from "./GoogleReturn";

export const metadata: Metadata = {
  title: "Signing in",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function GoogleReturnPage() {
  return <GoogleReturn />;
}
