"use client";

import { useEffect } from "react";
import { forgetLastPage } from "@/lib/last-page";

// On the not-found page: forget the page the iPhone app saved to reopen (useLastPage.ts).
// A deleted Hearth can load after the app has already saved its address, and it must
// not be reopened again and again. On the website nothing was saved, so this does nothing.
export default function ForgetLastPage() {
  useEffect(() => {
    forgetLastPage();
  }, []);
  return null;
}
