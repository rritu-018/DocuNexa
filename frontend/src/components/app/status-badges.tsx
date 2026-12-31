import { Check, X } from "lucide-react";
import type { DocumentListItem } from "@/lib/api/types";
import { cn } from "@/lib/utils";

type StatusFields = Pick<DocumentListItem, "processing_status" | "review_status">;

/**
 * Where a document is now, in the same few words everywhere: a person's
 * decision once there is one, the reading until then. Only what waits on a
 * person has a colour.
 */
export function documentStatus({ processing_status, review_status }: StatusFields) {
  if (processing_status === "failed") return { label: "Could not read", tone: "danger" } as const;
  if (!["completed", "review_required"].includes(processing_status)) {
    return { label: "Reading", tone: "quiet" } as const;
  }
  if (review_status === "approved") return { label: "Approved", tone: "done" } as const;
  if (review_status === "rejected") return { label: "Rejected", tone: "stopped" } as const;
  if (review_status === "in_review") return { label: "In review", tone: "waiting" } as const;
  if (processing_status === "review_required") return { label: "To review", tone: "waiting" } as const;
  return { label: "Ready", tone: "quiet" } as const;
}

const TONES = {
  waiting: "font-medium text-warning",
  danger: "font-medium text-danger",
  quiet: "text-muted",
  done: "text-muted",
  stopped: "text-muted",
};

export function DocumentStatus({ document, className }: { document: StatusFields; className?: string }) {
  const { label, tone } = documentStatus(document);
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", TONES[tone], className)}>
      {tone === "done" ? <Check className="size-3.5" aria-hidden /> : null}
      {tone === "stopped" ? <X className="size-3.5" aria-hidden /> : null}
      {label}
    </span>
  );
}

export function issueText({ issue_count, critical_count }: { issue_count: number; critical_count: number }) {
  if (issue_count === 0) return null;
  // One that blocks approval matters more than how many there are.
  if (critical_count > 0) return critical_count === 1 ? "1 error" : `${critical_count} errors`;
  return issue_count === 1 ? "1 thing to check" : `${issue_count} things to check`;
}

/** A page with a folded corner, naming the kind of file. */
export function FileTypeIcon({ filename, className }: { filename: string; className?: string }) {
  const extension = filename.includes(".") ? (filename.split(".").pop() ?? "").toLowerCase() : "";
  return (
    <span
      className={cn(
        "flex h-9 w-8 shrink-0 items-center justify-center rounded-[5px] rounded-tr-xl bg-paper-deep text-[10.5px] font-bold uppercase text-ink-soft",
        className,
      )}
      aria-hidden
    >
      {extension.slice(0, 4) || "file"}
    </span>
  );
}
