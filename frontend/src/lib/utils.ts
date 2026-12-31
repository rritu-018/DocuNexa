import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, formatDistanceToNowStrict, isToday, isYesterday, parseISO } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMoney(value: string | number | null | undefined, currency?: string | null) {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return String(value);
  // Unit prices can have up to four decimals. Rounding them here would show a
  // value the document does not contain.
  const digits = { minimumFractionDigits: 2, maximumFractionDigits: 4 };
  // Without a known currency only the number is shown, never a guessed symbol.
  // The missing currency is reported by the checks, next to its own field.
  if (!currency) {
    return new Intl.NumberFormat("en-US", digits).format(numeric);
  }
  if (!/^[A-Z]{3}$/.test(currency)) {
    return `${new Intl.NumberFormat("en-US", digits).format(numeric)} ${currency}`;
  }
  return new Intl.NumberFormat("en-US", { style: "currency", currency, ...digits }).format(numeric);
}

export function formatCompact(value: number) {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(
    value,
  );
}

export function parseDate(value: string | null | undefined) {
  if (!value) return null;
  try {
    const date = value.length <= 10 ? parseISO(`${value}T12:00:00`) : parseISO(value);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
}

export function formatDate(value: string | null | undefined, fallback = "—") {
  const date = parseDate(value);
  return date ? format(date, "MMM d, yyyy") : fallback;
}

export function formatDateTime(value: string | null | undefined, fallback = "—") {
  const date = parseDate(value);
  return date ? format(date, "MMM d, yyyy · HH:mm") : fallback;
}

export function relativeTime(value: string | null | undefined, fallback = "—") {
  const date = parseDate(value);
  if (!date) return fallback;
  if (isToday(date)) return `Today, ${format(date, "HH:mm")}`;
  if (isYesterday(date)) return `Yesterday, ${format(date, "HH:mm")}`;
  const distance = formatDistanceToNowStrict(date, { addSuffix: true });
  return distance;
}

export function shortId(value: string, length = 8) {
  return value.slice(0, length);
}

export function initials(name: string | null | undefined) {
  if (!name) return "?";
  const parts = name.split(/[^\p{L}\p{M}\p{N}']+/u).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

export function titleCase(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function humanizeAction(action: string) {
  const map: Record<string, string> = {
    "auth.login": "Signed in",
    "auth.logout": "Signed out",
    "document.uploaded": "Document uploaded",
    "processing.started": "Processing started",
    "processing.completed": "Processing completed",
    "processing.failed": "Processing failed",
    "processing.retry_requested": "Processing retry requested",
    "processing.extraction_requested": "Extraction request changed",
    "processing.ai_fallback": "AI unavailable, rules used",
    "processing.retry_scheduled": "Processing will be retried",
    "review.approved": "Document approved",
    "review.rejected": "Document rejected",
    "review.in_review": "Review started",
    "review.correction": "Field corrected",
    "document.field_corrected": "Field corrected",
    "document.validation_rerun": "Validation re-run",
    "document.critical_override": "Critical issue overridden",
    "document.deleted": "Document deleted",
    "duplicate.detected": "Possible duplicate found",
    "duplicate.confirmed": "Duplicate confirmed",
    "duplicate.dismissed": "Duplicate dismissed",
    "duplicate.deferred": "Duplicate deferred",
    "export.requested": "Export requested",
    "export.completed": "Export completed",
    "export.downloaded": "Export downloaded",
    "export.deleted": "Export deleted",
    "export.failed": "Export failed",
    "export.retry_scheduled": "Export will be retried",
    "document.result_downloaded": "Extracted data downloaded",
    "settings.updated": "Settings updated",
    "ai_consent.updated": "AI permissions updated",
    "member.role_changed": "Member role changed",
    "member.removed": "Member removed",
    "member.invited": "Member invited",
    "member.invite_revoked": "Invitation cancelled",
    "member.joined": "Member joined",
    "workspace.created": "Workspace created",
  };
  return map[action] ?? titleCase(action.split(".").pop() ?? action);
}

export function percent(value: number, total: number) {
  if (!total) return 0;
  return Math.round((value / total) * 100);
}

export function truncate(value: string, length = 48) {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

export function initialsColor(seed: string) {
  const palette = [
    "bg-[#dbe2ff] text-[#1a31b0]",
    "bg-[#dcf4e7] text-[#0c7448]",
    "bg-[#ffefd2] text-[#865000]",
    "bg-[#dcf0f8] text-[#0b6588]",
    "bg-[#fde9ec] text-[#bf1f3a]",
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) % 997;
  return palette[hash % palette.length]!;
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
