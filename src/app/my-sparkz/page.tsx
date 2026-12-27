import { mySparkzQueryOrDefault } from "@/lib/my-sparkz-view";
import HearthDrift from "@/app/_components/HearthDrift";
import MySparkzList from "./MySparkzList";

// The My Sparkz tab (Zaal, 25 Nov 2026: "the sparkz someone owns in what hearth they lie
// in"; 29 Nov 2026: "add way more info and filtering"): each Spark the signed-in person
// started or holds, with the Hearth it lives in. Sources in lib/my-sparkz.ts; filters,
// counts and row actions in lib/my-sparkz-view.ts.
//
// The filter and sort live in the URL (?kind=&sort=), read and Zod-checked here on the
// server, so a filtered view is a link anyone can open. /api/me/sparkz checks them again
// and filters server-side. A bad or stale value falls back to All, Newest.
export default async function MySparkzPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = mySparkzQueryOrDefault(await searchParams);
  return <MySparkzList query={query} drift={<HearthDrift />} />;
}
