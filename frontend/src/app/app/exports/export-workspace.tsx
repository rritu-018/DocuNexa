"use client";

import { LocalTime } from "@/components/local-time";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, SlidersHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ApiError, api, errorMessage } from "@/lib/api/client";
import type { ExportRecord } from "@/lib/api/types";
import { documentTypeOptions } from "@/lib/document-fields";
import { outputFormatLabel, outputFormats } from "@/lib/output-formats";
import { SectionTitle } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldError, Input, Label } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";

/** Shown instead of making an empty file. The keys are the API's error codes. */
const nothingToExport: Record<
  string,
  { title: string; body: string; action?: { label: string; href: string } }
> = {
  export_no_documents: {
    title: "Nothing to export yet",
    body: "Upload the documents whose data you want first.",
    action: { label: "Upload documents", href: "/app/documents/upload" },
  },
  export_none_approved: {
    title: "No approved documents yet",
    body: "Approve some first, or export all documents instead.",
    action: { label: "Review documents", href: "/app/review" },
  },
  export_no_match: {
    title: "No documents match",
    body: "Change the type, dates or search and try again.",
  },
  export_no_data: {
    title: "No data yet",
    body: "These documents are still being read, or could not be read.",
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
  const list = (value: string | string[]) => (Array.isArray(value) ? value.join(", ") : value).replace(/_/g, " ");
  const parts = [meta.approved_only !== false ? "Approved only" : "Also unapproved"];
  if (meta.document_type) {
    parts.push(documentTypeOptions.find((option) => option.value === meta.document_type)?.label ?? meta.document_type);
  }
  if (meta.from && meta.to) parts.push(`${formatDate(meta.from)} to ${formatDate(meta.to)}`);
  else if (meta.from) parts.push(`from ${formatDate(meta.from)}`);
  else if (meta.to) parts.push(`until ${formatDate(meta.to)}`);
  if (meta.search) parts.push(`“${meta.search}”`);
  if (meta.processing) parts.push(list(meta.processing));
  if (meta.review) parts.push(list(meta.review));
  if (meta.validation) parts.push(list(meta.validation));
  return parts.join(", ");
}

export function ExportWorkspace({ exports }: { exports: ExportRecord[] }) {
  const router = useRouter();
  const [approvedOnly, setApprovedOnly] = useState(true);
  const [narrowed, setNarrowed] = useState(false);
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
      toast.success("Making your file");
      router.refresh();
    } catch (caught) {
      if (explainNothing(caught)) return;
      setFormError(errorMessage(caught, "Could not make the file."));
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
      toast.success("Making your file again");
      router.refresh();
    } catch (caught) {
      if (explainNothing(caught)) return;
      toast.error("Could not make the file", { description: errorMessage(caught) });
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

      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          createExport();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_auto] sm:items-end">
          <Choice
            id="export-which"
            label="Documents"
            value={approvedOnly ? "approved" : "all"}
            onChange={(value) => setApprovedOnly(value === "approved")}
            options={[
              { value: "approved", label: "Approved documents" },
              { value: "all", label: "All documents, also unapproved" },
            ]}
          />
          <Choice id="export-format" label="File type" value={format} onChange={setFormat} options={outputFormats} />
          <Button type="submit" loading={creating} className="h-11 px-5 sm:h-10">
            {creating ? null : <Download />} Export
          </Button>
        </div>

        {approvedOnly ? null : (
          <p className="text-[14.5px] text-warning">
            The file will also contain documents that nobody has approved.
          </p>
        )}

        {narrowed ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Choice
              id="export-type"
              label="Document type"
              value={documentType}
              onChange={setDocumentType}
              options={[{ value: "all", label: "Any type" }, ...documentTypeOptions]}
            />
            <div>
              <Label htmlFor="export-from">Dated from</Label>
              <Input id="export-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </div>
            <div>
              <Label htmlFor="export-to">Dated until</Label>
              <Input id="export-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </div>
            <div>
              <Label htmlFor="export-search">Company or number</Label>
              <Input
                id="export-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                maxLength={200}
              />
            </div>
          </div>
        ) : (
          <Button type="button" variant="ghost" size="sm" className="-ml-3" onClick={() => setNarrowed(true)}>
            <SlidersHorizontal /> Only some of them
          </Button>
        )}
        {formError ? <FieldError>{formError}</FieldError> : null}
      </form>

      {exports.length > 0 ? (
        <section className="space-y-3 pt-6">
          <SectionTitle>Your files</SectionTitle>
          <ul className="divide-y divide-line border-y border-line">
            {exports.map((record) => {
              // Files made before empty exports were refused can still have no rows.
              const ready = record.status === "completed" && record.row_count !== 0;
              const busy = record.status === "queued" || record.status === "processing";
              return (
                <li key={record.id} className="flex items-center gap-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-medium text-ink">
                      {outputFormatLabel(record.format)}
                      {record.row_count !== null
                        ? `, ${record.row_count} document${record.row_count === 1 ? "" : "s"}`
                        : ""}
                    </p>
                    <p className="text-[14px] text-muted">{summarise(record)}</p>
                    {record.status === "failed" ? (
                      <p className="text-[14px] text-danger">{record.error_message ?? "This file could not be made."}</p>
                    ) : null}
                  </div>
                  <p className="hidden shrink-0 text-right text-[14px] text-muted sm:block">
                    <LocalTime value={record.created_at} />
                    {record.requested_by_name ? <span className="block text-[13px]">{record.requested_by_name}</span> : null}
                  </p>
                  <div className="flex shrink-0 items-center gap-1">
                    {busy ? (
                      <span className="inline-flex items-center gap-2 px-3 text-[14px] text-muted">
                        <Spinner className="size-3.5" /> Making it
                      </span>
                    ) : null}
                    {record.status === "failed" ? (
                      <Button variant="secondary" size="sm" loading={rerunning === record.id} onClick={() => rerun(record)}>
                        Try again
                      </Button>
                    ) : null}
                    {ready ? (
                      <Button asChild size="sm" variant="secondary">
                        <a href={`/api/v1/exports/${record.id}/download`}>
                          <Download /> Download
                        </a>
                      </Button>
                    ) : null}
                    {busy ? null : (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Delete this file"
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
        </section>
      ) : null}
    </div>
  );
}

function Choice({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
