"use client";

import { useEffect, useRef, useState } from "react";
import { GOOGLE_ATTEMPT_KEY, readGoogleReturn } from "@/lib/google-web";
import { googleTokenSignIn } from "@/lib/auth-session-client";

// Where Google sends someone after they pick an account (lib/google-web.ts).
export default function GoogleReturn() {
  const started = useRef(false);
  const [problem, setProblem] = useState<{ text: string; next: string } | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    async function finish() {
      let saved: string | null = null;
      try {
        saved = sessionStorage.getItem(GOOGLE_ATTEMPT_KEY);
        sessionStorage.removeItem(GOOGLE_ATTEMPT_KEY);
      } catch {
        // Storage blocked: the attempt cannot be matched, so it is refused below.
      }
      const back = readGoogleReturn(window.location.hash, saved);
      // Take the token out of the address bar and the history before anything else.
      window.history.replaceState(null, "", window.location.pathname);
      if (!back.ok) {
        if (back.cancelled) window.location.replace(back.next);
        else setProblem({ text: "Google sign-in did not finish. Try again.", next: back.next });
        return;
      }
      const error = await googleTokenSignIn(back.idToken, back.link);
      if (error) setProblem({ text: error, next: back.next });
      else window.location.replace(back.next);
    }
    void finish();
  }, []);

  return (
    <main className="mx-auto flex min-h-[50vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      {problem ? (
        <>
          <p role="alert">{problem.text}</p>
          <a href={problem.next} className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm">
            Go back
          </a>
        </>
      ) : (
        <p role="status">Signing you in...</p>
      )}
    </main>
  );
}
