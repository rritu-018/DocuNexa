"use client";

import { LocalTime } from "@/components/local-time";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  CopyCheck,
  GitCompareArrows,
  Loader2,
  ShieldQuestion,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api/client";
import type { DuplicateCandidate, DuplicateSide } from "@/lib/api/types";
import { FileTypeIcon, Status } from "@/components/app/status-badges";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/primitives";
import { formatDate, formatMoney } from "@/lib/utils";

type Filter = "pending" | "confirmed" | "not_duplicate" | "deferred" | "all";
type Resolution = "confirmed" | "not_duplicate" | "deferred";

const statusLabels: Record<string, string> = {
  pending: "Pending",
  confirmed: "Confirmed duplicate",
  not_duplicate: "Not a duplicate",
  deferred: "Deferred",
};

function statusVariant(status: string) {
  if (status === "confirmed") return "danger" as const;
  if (status === "not_duplicate") return "success" as const;
  if (status === "deferred") return "info" as const;
  return "warning" as const;
}

export function DuplicatesDesk({ candidates }: { candidates: DuplicateCandidate[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("pending");
  const [confirmation, setConfirmation] = useState<{
    candidate: DuplicateCandidate;
    resolution: "confirmed" | "not_duplicate";
  } | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const base = { pending: 0, confirmed: 0, not_duplicate: 0, deferred: 0, all: candidates.length };
    for (const candidate of candidates) {
      if (candidate.status === "pending") base.pending += 1;
      else if (candidate.status === "confirmed") base.confirmed += 1;
      else if (candidate.status === "not_duplicate") base.not_duplicate += 1;
      else if (candidate.status === "deferred") base.deferred += 1;
    }
    return base;
  }, [candidates]);

  const visible = useMemo(
    () => (filter === "all" ? candidates : candidates.filter((candidate) => candidate.status === filter)),
    [candidates, filter],
  );

  async function resolve(candidate: DuplicateCandidate, resolution: Resolution) {
    setResolvingId(candidate.id);
    try {
      await api.post(`/api/v1/duplicates/${candidate.id}/resolve`, { resolution });
      const message =
        resolution === "confirmed"
          ? "Duplicate confirmed and recorded"
          : resolution === "not_duplicate"
            ? "Dismissed as not a duplicate"
            : "Candidate deferred";
      toast.success(message, {
        description: "Both documents remain in the library. The decision is in the audit log.",
      });
      setConfirmation(null);
      router.refresh();
    } catch (caught) {
      toast.error("Could not record the decision", { description: errorMessage(caught) });
    } finally {
      setResolvingId(null);
    }
  }

  const tabs: { value: Filter; label: string }[] = [
    { value: "pending", label: "Pending" },
    { value: "confirmed", label: "Confirmed" },
    { value: "not_duplicate", label: "Dismissed" },
    { value: "deferred", label: "Deferred" },
    { value: "all", label: "All" },
  ];

  return (
    <div className="space-y-4">
      <div
        className="scrollbar-thin -mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0"
        role="group"
        aria-label="Views"
      >
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            aria-pressed={filter === tab.value}
            onClick={() => setFilter(tab.value)}
            className="focus-ring -mb-px whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-[13.5px] font-medium text-muted -outline-offset-2! transition-colors hover:text-ink aria-pressed:border-accent aria-pressed:text-ink"
          >
            {tab.label} <span className="numeric ml-1 font-normal text-muted">{counts[tab.value]}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={filter === "pending" ? <CheckCircle2 /> : <CopyCheck />}
          title={filter === "pending" ? "No duplicate candidates are waiting" : `No ${statusLabels[filter]?.toLowerCase() ?? filter} candidates`}
          description={
            filter === "pending"
              ? "New uploads are checked against the workspace's existing documents. Matches that pass the score threshold appear here."
              : "Choose another tab to see the rest of the duplicate history."
          }
        />
      ) : (
        <div className="space-y-3">
          {visible.map((candidate) => {
            const busy = resolvingId === candidate.id;
            const isOpen = candidate.status === "pending" || candidate.status === "deferred";
            return (
              <div
                key={candidate.id}
                className="overflow-hidden rounded-xl border border-line bg-surface"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Status tone={statusVariant(candidate.status)}>
                      {statusLabels[candidate.status] ?? candidate.status}
                    </Status>
                    <span className="text-[12.5px] text-muted">
                      Flagged <LocalTime value={candidate.created_at} />
                      {candidate.resolved_at ? <>, decided <LocalTime value={candidate.resolved_at} /></> : null}
                    </span>
                  </div>
                  <span
                    className="text-[13px] text-muted"
                    title="Worked out from vendor, number, date, amount and file. It is a guide, not a probability."
                  >
                    Match score <span className="numeric font-semibold text-ink">{candidate.match_score}</span>
                  </span>
                </div>

                <div className="grid gap-px bg-line md:grid-cols-[1fr_auto_1fr]">
                  <DuplicateSidePanel side={candidate.document} label="First document" />
                  <div className="flex items-center justify-center bg-surface px-3 py-2 text-muted">
                    <GitCompareArrows className="size-4" aria-hidden />
                    <span className="sr-only">compared with</span>
                  </div>
                  <DuplicateSidePanel side={candidate.candidate} label="Second document" />
                </div>

                <div className="flex flex-col gap-3 border-t border-line px-5 py-3 lg:flex-row lg:items-center lg:justify-between">
                  <p className="min-w-0 text-[13px] text-muted">
                    {candidate.match_reasons.length > 0 ? (
                      <>
                        Flagged for: <span className="text-ink-soft">{candidate.match_reasons.join(", ")}</span>
                      </>
                    ) : (
                      "No reasons were recorded."
                    )}
                  </p>

                  {isOpen ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {candidate.status === "pending" ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => resolve(candidate, "deferred")}
                          disabled={busy}
                        >
                          {busy ? <Loader2 className="animate-spin" /> : <ShieldQuestion />} Defer
                        </Button>
                      ) : null}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setConfirmation({ candidate, resolution: "not_duplicate" })}
                        disabled={busy}
                      >
                        <XCircle /> Not a duplicate
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => setConfirmation({ candidate, resolution: "confirmed" })}
                        disabled={busy}
                      >
                        <CopyCheck /> Confirm duplicate
                      </Button>
                    </div>
                  ) : (
                    <p className="text-[12.5px] text-muted">
                      Decision recorded. A new upload can still create a fresh candidate.
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        open={Boolean(confirmation)}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirmation?.resolution === "confirmed" ? "Confirm this duplicate?" : "Dismiss this candidate?"}
            </DialogTitle>
            <DialogDescription>
              {confirmation?.resolution === "confirmed"
                ? "Both documents stay in the library with their own extracted fields and review state. The pair is marked confirmed in the append-only audit history."
                : "The pair is marked as not a duplicate. The documents are untouched and remain searchable."}
            </DialogDescription>
          </DialogHeader>
          {confirmation ? (
            <div className="space-y-1.5 rounded-lg border border-line bg-paper-deep/35 px-3 py-2.5 text-[13px] text-ink-soft">
              <p className="truncate">
                <span className="text-muted">A · </span>
                {confirmation.candidate.document.vendor_name ?? confirmation.candidate.document.filename}
                {confirmation.candidate.document.document_number
                  ? ` · ${confirmation.candidate.document.document_number}`
                  : ""}
              </p>
              <p className="truncate">
                <span className="text-muted">B · </span>
                {confirmation.candidate.candidate.vendor_name ?? confirmation.candidate.candidate.filename}
                {confirmation.candidate.candidate.document_number
                  ? ` · ${confirmation.candidate.candidate.document_number}`
                  : ""}
              </p>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmation(null)}>
              Cancel
            </Button>
            <Button
              variant={confirmation?.resolution === "confirmed" ? "primary" : "danger"}
              loading={Boolean(resolvingId)}
              onClick={() => {
                if (confirmation) resolve(confirmation.candidate, confirmation.resolution);
              }}
            >
              {confirmation?.resolution === "confirmed" ? "Confirm duplicate" : "Mark as not duplicate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DuplicateSidePanel({ side, label }: { side: DuplicateSide; label: string }) {
  return (
    <div className="row-link min-w-0 bg-surface p-5 transition-colors hover:bg-surface-muted">
      <p className="text-[12.5px] text-muted">{label}</p>
      <div className="mt-2 flex items-start gap-3">
        <FileTypeIcon filename={side.filename} />
        <div className="min-w-0 flex-1">
          <Link
            href={`/app/documents/${side.id}`}
            className="row-target block truncate text-[14px] font-medium text-ink"
          >
            {side.vendor_name ?? side.filename}
          </Link>
          <p className="truncate text-[12.5px] text-muted">{side.document_number ?? side.filename}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="numeric text-[14px] font-medium text-ink">{formatMoney(side.total_amount, side.currency)}</p>
          <p className="text-[12.5px] text-muted">{formatDate(side.document_date)}</p>
        </div>
      </div>
      <p className="mt-3 pl-11 text-[13px] text-muted first-letter:uppercase">
        {side.processing_status.replace(/_/g, " ")}, {side.review_status.replace(/_/g, " ")}
      </p>
    </div>
  );
}
