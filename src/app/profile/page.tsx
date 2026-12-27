import { cookies } from "next/headers";
import { readSessionClaims, SESSION_COOKIE } from "@/lib/session";
import { isAlphaAllowed } from "@/lib/alpha-access";
import ProfileScreen from "./ProfileScreen";

// Me. The session is read here, from the cookie that came with the request, so the page
// arrives knowing who is signed in. It used to ask /api/auth/me from the browser first and
// showed "Checking your sign-in..." for up to 7 seconds on a cold server (27 Dec 2026).
// Same rule as sessionClaims: while the private alpha is locked, a session for somebody who
// is not on the list is no session.
export default async function ProfilePage() {
  const claims = readSessionClaims((await cookies()).get(SESSION_COOKIE)?.value);
  const session = isAlphaAllowed(claims) ? claims : null;
  return (
    <ProfileScreen
      first={{ fid: session?.fid ?? null, address: session?.address ?? null, accountId: session?.accountId ?? null }}
    />
  );
}
