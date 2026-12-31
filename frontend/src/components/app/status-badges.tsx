import { Badge, processingTone, reviewTone, validationTone } from "@/components/ui/badge";
import type { DocumentListItem } from "@/lib/api/types";
import { cn } from "@/lib/utils";

export function ProcessingBadge({ status, label }: { status: string; label?: string }) {
  const labelMap: Record<string, string> = {
    queued: "Queued",
    uploaded: "Uploaded",
    extracting: "Extracting",
    validating: "Validating",
    completed: "Completed",
    review_required: "Review required",
    failed: "Failed",
  };
  return (
    <Badge variant={processingTone(status)} dot>
      {label ?? labelMap[status] ?? status}
    </Badge>
  );
}

export function ReviewBadge({ status, label }: { status: string; label?: string }) {
  const labelMap: Record<string, string> = {
    not_reviewed: "Not reviewed",
    in_review: "In review",
    approved: "Approved",
    rejected: "Rejected",
  };
  return <Badge variant={reviewTone(status)}>{label ?? labelMap[status] ?? status}</Badge>;
}

export function ValidationBadge({ status, label }: { status: string; label?: string }) {
  const labelMap: Record<string, string> = {
    valid: "No issues",
    warnings: "Warnings",
    invalid: "Needs correction",
    not_validated: "Not validated",
  };
  return <Badge variant={validationTone(status)}>{label ?? labelMap[status] ?? status}</Badge>;
}

export function SeverityBadge({ severity }: { severity: string }) {
  const variant =
    severity === "critical" ? "danger" : severity === "error" ? "danger" : severity === "warning" ? "warning" : "info";
  return (
    <Badge variant={variant} className="capitalize">
      {severity}
    </Badge>
  );
}

const DOT = {
  neutral: "bg-line-strong",
  outline: "bg-line-strong",
  accent: "bg-accent",
  success: "bg-chart-2",
  warning: "bg-warning-fill",
  danger: "bg-danger",
  info: "bg-chart-1",
};

/** A status in a list: a small cell and plain words, so a column of them stays quiet. */
export function Status({ tone, children }: { tone: keyof typeof DOT; children: React.ReactNode }) {
  return (
    <span className="flex w-fit items-center gap-2 whitespace-nowrap text-[13px] text-ink-soft">
      <span className={cn("size-2 shrink-0 rounded-[2.5px]", DOT[tone])} aria-hidden />
      {children}
    </span>
  );
}

type StatusFields = Pick<
  DocumentListItem,
  "processing_status" | "processing_status_label" | "review_status" | "review_status_label"
>;

/** Where a document is now: a person's decision once there is one, the reading until then. */
export function DocumentStatus({ document }: { document: StatusFields }) {
  const read = document.processing_status === "completed" || document.processing_status === "review_required";
  if (!read || document.review_status === "not_reviewed") {
    return <Status tone={processingTone(document.processing_status)}>{document.processing_status_label}</Status>;
  }
  return <Status tone={reviewTone(document.review_status)}>{document.review_status_label}</Status>;
}

/** What the checks found, in one line. */
export function DocumentChecks({
  document,
}: {
  document: Pick<DocumentListItem, "validation_status_label" | "issue_count" | "critical_count">;
}) {
  const { issue_count: issues, critical_count: critical } = document;
  if (issues === 0) {
    return <span className="whitespace-nowrap text-[13px] text-muted">{document.validation_status_label}</span>;
  }
  return (
    <span className={cn("whitespace-nowrap text-[13px]", critical > 0 ? "text-danger" : "text-warning")}>
      {issues} issue{issues === 1 ? "" : "s"}
      {critical > 0 ? `, ${critical} critical` : ""}
    </span>
  );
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
