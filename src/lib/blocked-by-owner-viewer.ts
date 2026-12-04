import { cookies } from "next/headers";
import { readSessionClaims, SESSION_COOKIE } from "@/lib/session";
import { ownersWhoBlocked } from "@/lib/blocked-by-owner";

// Server components (Home, a Hearth page, Search) have no NextRequest; they read the
// session cookie through next/headers. Same answer as ownersWhoBlocked(sessionClaims(req)).
// Throws on a failed read (fail closed).
export async function viewerOwnersWhoBlocked(): Promise<Set<string>> {
  const jar = await cookies();
  return ownersWhoBlocked(readSessionClaims(jar.get(SESSION_COOKIE)?.value));
}
