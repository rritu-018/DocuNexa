"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

// Workspaces, invitations and reset links are nobody else's business.
const PRIVATE_PAGES = /^\/(?:app|invite|reset-password)(?:\/|$)/;

/** Counts visits to the public pages. Everything after "?" or "#" is cut off. */
export function publicPagesOnly(event: BeforeSendEvent): BeforeSendEvent | null {
  const url = new URL(event.url, window.location.origin);
  if (PRIVATE_PAGES.test(url.pathname)) return null;
  return { ...event, url: url.origin + url.pathname };
}

export function SiteAnalytics() {
  return <Analytics beforeSend={publicPagesOnly} />;
}
