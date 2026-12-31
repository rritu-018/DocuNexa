"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

// Workspaces, invitations and reset links are nobody else's business.
const PRIVATE_PAGES = /^\/(?:app|invite|reset-password)(?:\/|$)/;

/** Lets only the public pages be reported. Everything after "?" or "#" is cut off. */
export function publicPagesOnly<T extends { url: string }>(event: T): T | null {
  const url = new URL(event.url, window.location.origin);
  if (PRIVATE_PAGES.test(url.pathname)) return null;
  return { ...event, url: url.origin + url.pathname };
}

/** Vercel's visit counts and page speed measurements. */
export function SiteAnalytics() {
  return (
    <>
      <Analytics beforeSend={publicPagesOnly} />
      <SpeedInsights beforeSend={publicPagesOnly} />
    </>
  );
}
