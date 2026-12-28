"use client";

import { useSyncExternalStore } from "react";
import { formatDateTime, parseDate, relativeTime } from "@/lib/utils";

const never = () => () => {};

/**
 * A time in the reader's own time zone. The server does not know that zone, so
 * it sends the UTC date and the browser fills in the rest.
 */
export function LocalTime({
  value,
  exact = false,
}: {
  value: string | null | undefined;
  exact?: boolean;
}) {
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  if (inBrowser) return <>{exact ? formatDateTime(value) : relativeTime(value)}</>;
  const date = parseDate(value);
  return <>{date ? date.toISOString().slice(0, 10) : "—"}</>;
}
