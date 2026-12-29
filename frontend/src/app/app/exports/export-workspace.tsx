"use client";

import { LocalTime } from "@/components/local-time";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError, api, errorMessage } from "@/lib/api/client";
import type { ExportRecord } from "@/lib/api/types";
import { documentTypeOptions } from "@/lib/document-fields";
import { outputFormatLabel, outputFormats } from "@/lib/output-formats";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/toggle";
import { Alert, EmptyState, Spinner } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";

/** Shown instead of making an empty file. The keys are the API's error codes. */
const nothingToExport: Record<
  string,
  { title: string; body: string; action?: { label: string; href: string } }
> = {
  export_no_documents: {
    title: "Add your data first",
    body: "There is nothing to export yet. Upload the documents whose data you want, then come back to export it.",
    action: { label: "Upload documents", href: "/app/documents/upload" },
  },
  export_none_approved: {
    title: "No approved documents yet",
    body: "Your documents have not been approved, so there is nothing to export. Approve them first, or turn off “Approved only”.",
    action: { label: "Review documents", href: "/app/review" },
  },
  export_no_match: {
    title: "No documents match",
    body: "None of your documents fit these filters. Change the document type, dates or search and try again.",
  },
  export_no_data: {
    title: "No data to export yet",
    body: "Nothing has been read from these documents. They may still be processing, or reading them may have failed.",
    action: { label: "Check documents", href: "/app/documents" },
  },
};

interface FiltersPayload {
  approved_only: boolean;
  document_type: string | null;
  from: string | null;
  to: string | null;
  search: string | null;
}

function summarise(record: ExportRecord) {
  const meta = record.filter_metadata ?? {};
  const parts: string[] = [];
  if (meta.approved_only !== false) parts.push("Approved only");
  else parts.push("All review states (including unapproved)");
  if (meta.document_type) {
    const match = documentTypeOptions.find((option) => option.value === meta.document_type);
    parts.push(match?.label ?? meta.document_type);
  }
  if (meta.search) parts.push(`search “${meta.search}”`);
  if (meta.from || meta.to) {
    parts.push(`${meta.from ? formatDate(meta.from) : "any"} → ${meta.to ? formatDate(meta.to) : "any"}`);
  }
  if (meta.processing) parts.push(`processing ${Array.isArray(meta.processing) ? meta.processing.join(", ") : meta.processing}`);
  if (meta.review) parts.push(`review ${Array.isArray(meta.review) ? meta.review.join(", ") : meta.review}`);
  if (meta.validation) parts.push(`validation ${meta.validation}`);
  if (meta.document_ids && meta.document_ids.length > 0) {
    parts.push(`${meta.document_ids.length} specific document${meta.document_ids.length === 1 ? "" : "s"}`);
  }
  return parts.join(" · ");
}

export function ExportWorkspace({ exports }: { exports: ExportRecord[] }) {
  const router = useRouter();
  const [approvedOnly, setApprovedOnly] = useState(true);
  const [format, setFormat] = useState("xlsx");
  const [documentType, setDocumentType] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [missingOpen, setMissingOpen] = useState(false);
  const [rerunning, setRerunning] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const hasActive = exports.some((record) => record.status === "queued" || record.status === "processing");

  useEffect(() => {
    if (!hasActive) return;
    const timer = window.setInterval(() => router.refresh(), 4000);
    return () => window.clearInterval(timer);
  }, [hasActive, router]);

  const stats = useMemo(() => {
    return exports.reduce(
      (accumulator, record) => {
        if (record.status === "completed") {
          accumulator.completed += 1;
          accumulator.rows += record.row_count ?? 0;
        } else if (record.status === "failed") {
          accumulator.failed += 1;
        } else {
          accumulator.active += 1;
        }
        return accumulator;
      },
      { completed: 0, failed: 0, active: 0, rows: 0 },
    );
  }, [exports]);

  function currentFilters(): FiltersPayload | null {
    if (from && to && from > to) {
      setFormError("The start date must be on or before the end date.");
      return null;
    }
    return {
      approved_only: approvedOnly,
      document_type: documentType === "all" ? null : documentType,
      from: from || null,
      to: to || null,
      search: search.trim() || null,
    };
  }

  /** Opens the pop-up when the API found nothing to put in the file. */
  function explainNothing(caught: unknown) {
    if (!(caught instanceof ApiError) || !Object.hasOwn(nothingToExport, caught.code)) return false;
    setMissing(caught.code);
    setMissingOpen(true);
    return true;
  }

  async function createExport() {
    setFormError(null);
    const filters = currentFilters();
    if (!filters) return;
    setCreating(true);
    try {
      await api.post("/api/v1/exports", { filters, format });
      toast.success("Export queued", {
        description: "The file is being made. This page refreshes until it is ready.",
      });
      setSearch("");
      router.refresh();
    } catch (caught) {
      if (explainNothing(caught)) return;
      const message = errorMessage(caught, "Could not queue the export.");
      setFormError(message);
      toast.error("Export not queued", { description: message });
    } finally {
      setCreating(false);
    }
  }

  async function rerun(record: ExportRecord) {
    setRerunning(record.id);
    try {
      await api.post("/api/v1/exports", {
        filters: record.filter_metadata ?? {},
        format: record.format,
      });
      toast.success("Export queued again with the same filters");
      router.refresh();
    } catch (caught) {
      if (explainNothing(caught)) return;
      toast.error("Could not queue the export", { description: errorMessage(caught) });
    } finally {
      setRerunning(null);
    }
  }

  async function remove(record: ExportRecord) {
    setDeleting(record.id);
    try {
      await api.delete(`/api/v1/exports/${record.id}`);
      toast.success("Export deleted");
      router.refresh();
    } catch (caught) {
      toast.error("Could not delete the export", { description: errorMessage(caught) });
    } finally {
      setDeleting(null);
    }
  }

  const notice = missing ? nothingToExport[missing] : null;

  return (
    <div className="space-y-5">
      <Dialog open={missingOpen} onOpenChange={setMissingOpen}>
        {notice ? (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{notice.title}</DialogTitle>
              <DialogDescription>{notice.body}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant={notice.action ? "ghost" : "primary"}
                onClick={() => setMissingOpen(false)}
              >
                {notice.action ? "Close" : "Change filters"}
              </Button>
              {notice.action ? (
                <Button asChild>
                  <Link href={notice.action.href}>{notice.action.label}</Link>
                </Button>
              ) : null}
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Completed" value={stats.completed} icon={<CheckCircle2 />} tone="good" />
        <SummaryCard label="In progress" value={stats.active} icon={<Clock3 />} tone={stats.active > 0 ? "warn" : "default"} />
        <SummaryCard label="Failed" value={stats.failed} icon={<AlertTriangle />} tone={stats.failed > 0 ? "bad" : "default"} />
        <SummaryCard label="Documents exported" value={stats.rows} icon={<FileSpreadsheet />} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(340px,0.85fr)_minmax(0,1.15fr)] xl:items-start">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>New export</CardTitle>
              <p className="mt-1 text-[13.5px] text-muted">Choose the file type and what to include.</p>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-start justify-between gap-4 rounded-lg border border-line bg-paper-deep/30 px-3.5 py-3">
              <div>
                <p className="text-[13.5px] font-medium text-ink">
                  Approved only{approvedOnly ? "" : " — off"}
                </p>
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
                  Include only documents with an approved review status. Turning this off includes
                  unapproved, rejected and still-in-review records.
                </p>
              </div>
              <Switch
                checked={approvedOnly}
                onCheckedChange={setApprovedOnly}
                aria-label="Export approved documents only"
              />
            </div>

            {approvedOnly ? null : (
              <Alert tone="warning" title="Unapproved records will be exported">
                This file will contain documents that no person has approved. Use it for review or
                reconciliation only, not as an approved ledger.
              </Alert>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="export-format">File type</Label>
                <Select value={format} onValueChange={setFormat}>
                  <SelectTrigger id="export-format">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {outputFormats.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="export-type">Document type</Label>
                <Select value={documentType} onValueChange={setDocumentType}>
                  <SelectTrigger id="export-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any document type</SelectItem>
                    {documentTypeOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="export-from">Document date from</Label>
                <Input id="export-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
              </div>
              <div>
                <Label htmlFor="export-to">Document date to</Label>
                <Input id="export-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="export-search">Search</Label>
                <Input
                  id="export-search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  maxLength={200}
                  placeholder="Vendor, document number or filename"
                />
              </div>
            </div>

            {formError ? (
              <Alert tone="danger" title="Export not queued">
                {formError}
              </Alert>
            ) : null}

            <Button onClick={createExport} loading={creating} className="w-full">
              {creating ? null : <Download />} Create export
            </Button>
            <p className="text-[12.5px] leading-relaxed text-muted">
              Filters are resolved when the worker runs, so a document approved after you queue this
              export can still be included. Re-queue if you need a later snapshot.
            </p>
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader className="pb-3">
            <div>
              <CardTitle>Export history</CardTitle>
              <p className="mt-1 text-[13.5px] text-muted">
                {exports.length === 0
                  ? "No exports yet"
                  : `${exports.length} export${exports.length === 1 ? "" : "s"} · newest first`}
              </p>
            </div>
            {hasActive ? (
              <Badge variant="info" dot>
                worker running
              </Badge>
            ) : null}
          </CardHeader>

          {exports.length === 0 ? (
            <EmptyState
              icon={<Download />}
              title="No exports yet"
              description="Create one and it appears here with a download button once it is ready."
              className="border-0 bg-transparent"
            />
          ) : (
            <ul className="divide-y divide-line">
              {exports.map((record) => {
                // Files made before empty exports were refused can still have no rows.
                const ready = record.status === "completed" && record.row_count !== 0;
                const busy = record.status === "queued" || record.status === "processing";
                return (
                  <li
                    key={record.id}
                    className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-surface-muted/70 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <ExportStatus status={record.status} />
                        <span className="text-[13px] font-medium text-ink">
                          {outputFormatLabel(record.format)}
                        </span>
                        <span className="text-[13px] text-ink-soft">
                          {record.row_count !== null
                            ? `${record.row_count} document${record.row_count === 1 ? "" : "s"}`
                            : busy
                              ? "counting documents…"
                              : "no documents"}
                        </span>
                      </div>
                      <p className="mt-1.5 max-w-xl text-[12.5px] leading-relaxed text-muted">
                        {summarise(record)}
                      </p>
                      <p className="mt-1 text-[12px] text-muted">
                        {record.requested_by_name ? `${record.requested_by_name} · ` : ""}
                        queued <LocalTime value={record.created_at} />
                        {record.completed_at ? <> · finished <LocalTime value={record.completed_at} exact /></> : null}
                      </p>
                      {record.error_message ? (
                        <p className="mt-1.5 rounded-md border border-danger/20 bg-danger-soft/60 px-2 py-1 text-[12.5px] text-danger">
                          {record.error_message}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {busy ? (
                        <span className="inline-flex items-center gap-1.5 text-[13px] text-muted">
                          <Spinner className="size-3.5" /> Generating
                        </span>
                      ) : null}
                      {record.status === "failed" ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={rerunning === record.id}
                          onClick={() => rerun(record)}
                        >
                          <RefreshCw /> Run again
                        </Button>
                      ) : null}
                      {ready ? (
                        <Button asChild size="sm">
                          <a href={`/api/v1/exports/${record.id}/download`}>
                            <Download /> Download
                          </a>
                        </Button>
                      ) : null}
                      {busy ? null : (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Delete this export"
                          loading={deleting === record.id}
                          onClick={() => remove(record)}
                        >
                          {deleting === record.id ? null : <Trash2 />}
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <Alert tone="neutral" icon={<Sparkles />} title="What is in the file">
        Documents with a request give exactly the values and tables you asked for. The others give the
        standard fields and line items. Your corrections are included. CSV puts each document on one
        row; Excel gives every kind of table its own sheet.
      </Alert>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  icon,
  tone = "default",
}: {
  label: string;
  value: number;
  icon: ReactNode;
  tone?: "default" | "good" | "warn" | "bad";
}) {
  const tones = {
    default: "text-muted",
    good: "text-success",
    warn: "text-warning",
    bad: "text-danger",
  };
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between">
        <p className="text-[12.5px] font-semibold text-muted">{label}</p>
        <span className={`[&_svg]:size-4 ${tones[tone]}`}>{icon}</span>
      </div>
      <p className="mt-3 font-display text-[1.6rem] font-semibold leading-none numeric text-ink">{value}</p>
    </div>
  );
}

function ExportStatus({ status }: { status: ExportRecord["status"] }) {
  const map: Record<ExportRecord["status"], { label: string; variant: "success" | "warning" | "danger" | "info" }> = {
    completed: { label: "Completed", variant: "success" },
    queued: { label: "Queued", variant: "info" },
    processing: { label: "Processing", variant: "warning" },
    failed: { label: "Failed", variant: "danger" },
  };
  const entry = map[status];
  return (
    <Badge variant={entry.variant} dot>
      {entry.label}
    </Badge>
  );
}
