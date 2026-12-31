import ExplorePage from "../explore/page";

// Listen on its own address, so the app's bottom bar can have it as a tab (Zaal, 31 Dec 2026:
// "We need a listen button at bottom of app"). A tab is picked by path, and /explore?music=1
// shares its path with Explore. Same page as that address, which still works.
export const dynamic = "force-dynamic";

export default function ListenPage() {
  return <ExplorePage searchParams={Promise.resolve({ music: "1" })} />;
}
