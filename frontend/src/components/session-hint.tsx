"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { ApiError, apiRequest } from "@/lib/api/client";
import { isMarkedSignedIn, markSignedIn } from "@/lib/session-hint";

/** Asks the API once per visit, and again while signed in, whether the session still holds. */
export function SessionHint() {
  const pathname = usePathname();
  const inApp = /^\/app(\/|$)/.test(pathname);
  const checked = useRef(false);

  useEffect(() => {
    // The app layout has already checked the session on the server.
    if (inApp || (checked.current && !isMarkedSignedIn())) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiRequest("/api/v1/auth/me", { cache: "no-store", signal, retries: 0 })
      .then(() => true)
      .catch((error: unknown) => {
        // Anything but a clear answer, such as an outage, keeps what we knew.
        return error instanceof ApiError && error.status === 401 ? false : null;
      })
      .then((signedIn) => {
        if (signal.aborted || signedIn === null) return;
        checked.current = true;
        markSignedIn(signedIn);
      });
    return () => controller.abort();
  }, [pathname, inApp]);

  return null;
}
