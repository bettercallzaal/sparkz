import { myHearthsQueryOrDefault } from "@/lib/my-hearths-view";
import HearthDrift from "@/app/_components/HearthDrift";
import MyHearthsList from "./MyHearthsList";

// The My Hearths tab: Hearths the signed-in person owns or contributes to
// (/api/me/hearths, rules in lib/my-sparkz.ts; chips, search, sort and row details in
// lib/my-hearths-view.ts).
//
// The role chip, search and sort live in the URL (?role=&q=&sort=), read and Zod-checked
// here on the server, so a filtered view is a link anyone can open. /api/me/hearths
// checks them again and filters server-side. A bad or stale value falls back to All,
// Last activity, no search.
export default async function MyHearthsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = myHearthsQueryOrDefault(await searchParams);
  return <MyHearthsList query={query} drift={<HearthDrift />} />;
}
