import { LocalTime } from "@/components/local-time";
import { Suspense } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  CopyCheck,
  FileStack,
  Plus,
  Upload,
} from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { ProcessingBadge, ReviewBadge, ValidationBadge, FileTypeIcon } from "@/components/app/status-badges";
import { Button } from "@/components/ui/button";
import { EmptyState, Alert } from "@/components/ui/primitives";
import { DocumentFilters } from "./document-filters";
import { filterKeys } from "./filter-keys";
import { serverApi } from "@/lib/api/server";
import type { PaginatedDocuments } from "@/lib/api/types";
import { formatDate, formatMoney, shortId } from "@/lib/utils";

export const metadata = { title: "Documents" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function DocumentsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const apiParams = new URLSearchParams();
  const allowed = [
    "search",
    "processing",
    "review",
    "document_type",
    "validation",
    "from",
    "to",
    "sort",
    "direction",
    "page",
    "page_size",
    "approved_only",
    "has_duplicates",
    "needs_review",
    "failed",
  ];
  for (const key of allowed) {
    const value = first(params[key]);
    if (value) apiParams.set(key, value);
  }

  let data: PaginatedDocuments | null = null;
  let error: string | null = null;
  try {
    data = await serverApi<PaginatedDocuments>(`/api/v1/documents?${apiParams.toString()}`);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load documents.";
  }

  const hasFilters = filterKeys.some((key) => Boolean(first(params[key])));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Documents"
        description="Every file in this workspace and where it is in the process."
        actions={
          <Button asChild>
            <Link href="/app/documents/upload">
              <Plus /> Upload documents
            </Link>
          </Button>
        }
      />

      <Suspense fallback={<div className="skeleton h-[92px] rounded-xl" />}>
        <DocumentFilters total={data?.total ?? 0} />
      </Suspense>

      {error ? (
        <Alert tone="danger" title="Could not load documents">
          {error}
        </Alert>
      ) : null}

      {!error && data && data.items.length === 0 ? (
        data.total > 0 ? (
          <EmptyState
            icon={<FileStack />}
            title="No more documents"
            description="This page is past the end of the list."
            action={
              <Button asChild variant="secondary">
                <Link href="/app/documents">First page</Link>
              </Button>
            }
          />
        ) : hasFilters ? (
          <EmptyState
            icon={<FileStack />}
            title="No documents match these filters"
            description="Try a different status, type or search term."
            action={
              <Button asChild variant="secondary">
                <Link href="/app/documents">Clear all filters</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Upload />}
            title="The library is empty"
            description="Upload a PDF, photo, scan or Office file and say what you want from it."
            action={
              <Button asChild>
                <Link href="/app/documents/upload">
                  <Upload /> Upload your first document
                </Link>
              </Button>
            }
          />
        )
      ) : null}

      {data && data.items.length > 0 ? (
        <>
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <div className="divide-y divide-line/80 sm:hidden">
              {data.items.map((document) => (
                <Link key={document.id} href={`/app/documents/${document.id}`} className="block min-w-0 px-4 py-3.5">
                  <div className="flex items-start gap-2.5">
                    <FileTypeIcon filename={document.filename} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium text-ink">{document.filename}</p>
                      <p className="mt-0.5 truncate text-[13px] text-muted">
                        {document.vendor_name ?? "—"} · {document.document_number ?? "No number"} ·{" "}
                        {formatDate(document.document_date)}
                      </p>
                    </div>
                    <span className="shrink-0 text-right">
                      <span className="block text-[14px] font-medium numeric text-ink">
                        {formatMoney(document.total_amount, document.currency)}
                      </span>
                      <span className="block text-[12px] text-muted">{document.document_type_label}</span>
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <ProcessingBadge status={document.processing_status} label={document.processing_status_label} />
                    <ReviewBadge status={document.review_status} label={document.review_status_label} />
                    <ValidationBadge status={document.validation_status} label={document.validation_status_label} />
                    {document.issue_count > 0 ? (
                      <span
                        className={`inline-flex items-center gap-1 text-[12px] ${document.critical_count > 0 ? "text-danger" : "text-warning"}`}
                      >
                        {document.critical_count > 0 ? <AlertTriangle className="size-2.5" /> : null}
                        {document.issue_count} issue{document.issue_count === 1 ? "" : "s"}
                        {document.critical_count > 0 ? ` · ${document.critical_count} critical` : ""}
                      </span>
                    ) : null}
                    {document.duplicate_count > 0 ? (
                      <span className="inline-flex items-center gap-0.5 text-[12px] text-warning">
                        <CopyCheck className="size-2.5" /> {document.duplicate_count} duplicate
                        {document.duplicate_count === 1 ? "" : "s"}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-2 text-[12.5px] text-muted">
                    Received <LocalTime value={document.created_at} /> · <span className="font-mono">{shortId(document.id, 6)}</span>
                  </p>
                </Link>
              ))}
            </div>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[1040px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line bg-paper-deep/35 text-[12px] text-muted">
                    <th className="px-4 py-2.5 font-semibold">Document</th>
                    <th className="px-3 py-2.5 font-semibold">Vendor / number</th>
                    <th className="px-3 py-2.5 font-semibold">Document date</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Total</th>
                    <th className="px-3 py-2.5 font-semibold">Processing</th>
                    <th className="px-3 py-2.5 font-semibold">Review</th>
                    <th className="px-3 py-2.5 font-semibold">Validation</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Received</th>
                    <th className="w-10 px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/80">
                  {data.items.map((document) => (
                    <tr key={document.id} className="group transition-colors hover:bg-surface/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <FileTypeIcon filename={document.filename} />
                          <div className="min-w-0">
                            <Link
                              href={`/app/documents/${document.id}`}
                              className="block max-w-[210px] truncate text-[13.5px] font-medium text-ink group-hover:text-accent"
                            >
                              {document.filename}
                            </Link>
                            <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted">
                              <span className="rounded bg-paper-deep px-1 py-0.5 font-mono text-[11.5px]">
                                {shortId(document.id, 6)}
                              </span>
                              {document.duplicate_count > 0 ? (
                                <span className="inline-flex items-center gap-0.5 text-warning">
                                  <CopyCheck className="size-2.5" /> {document.duplicate_count}
                                </span>
                              ) : null}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <p className="max-w-[180px] truncate text-[13px] text-ink-soft">
                          {document.vendor_name ?? "—"}
                        </p>
                        <p className="mt-0.5 max-w-[180px] truncate font-mono text-[12px] text-muted">
                          {document.document_number ?? "No number"}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-[13px] text-muted">{formatDate(document.document_date)}</td>
                      <td className="px-3 py-3 text-right">
                        <p className="text-[13px] font-medium numeric text-ink">
                          {formatMoney(document.total_amount, document.currency)}
                        </p>
                        <p className="text-[12px] text-muted">{document.document_type_label}</p>
                      </td>
                      <td className="px-3 py-3">
                        <ProcessingBadge
                          status={document.processing_status}
                          label={document.processing_status_label}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <ReviewBadge status={document.review_status} label={document.review_status_label} />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <ValidationBadge
                            status={document.validation_status}
                            label={document.validation_status_label}
                          />
                          {document.issue_count > 0 ? (
                            <span
                              className={`inline-flex items-center gap-1 text-[12px] ${document.critical_count > 0 ? "text-danger" : "text-warning"}`}
                            >
                              {document.critical_count > 0 ? (
                                <AlertTriangle className="size-2.5" />
                              ) : null}
                              {document.issue_count} issue{document.issue_count === 1 ? "" : "s"}
                              {document.critical_count > 0 ? ` · ${document.critical_count} critical` : ""}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right text-[12.5px] text-muted">
                        <LocalTime value={document.created_at} />
                      </td>
                      <td className="px-3 py-3">
                        <Link
                          href={`/app/documents/${document.id}`}
                          className="focus-ring inline-flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface hover:text-ink"
                          aria-label={`Open ${document.filename}`}
                        >
                          <ChevronRight className="size-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-3 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[12.5px] text-muted">
                Showing{" "}
                <span className="font-medium text-ink-soft">
                  {(data.page - 1) * data.page_size + 1}–{Math.min(data.page * data.page_size, data.total)}
                </span>{" "}
                of <span className="font-medium text-ink-soft">{data.total}</span>
              </p>
              <Pagination page={data.page} totalPages={data.total_pages} params={params} />
            </div>
          </div>

          {data.items.some((item) => item.processing_status === "failed") ? (
            <Alert
              tone="warning"
              icon={<AlertTriangle />}
              title="Some processing runs failed"
              action={
                <Button asChild size="sm" variant="secondary">
                  <Link href="/app/documents?processing=failed">
                    Open failures <ArrowUpRight />
                  </Link>
                </Button>
              }
            >
              Open a failed document to see why, and try again from there.
            </Alert>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function Pagination({
  page,
  totalPages,
  params,
}: {
  page: number;
  totalPages: number;
  params: Record<string, string | string[] | undefined>;
}) {
  if (totalPages <= 1) return null;

  function href(target: number) {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (key === "page") continue;
      const single = first(value);
      if (single) next.set(key, single);
    }
    next.set("page", String(target));
    return `/app/documents?${next.toString()}`;
  }

  const pages: number[] = [];
  const start = Math.max(1, Math.min(page - 1, totalPages - 2));
  for (let index = start; index <= Math.min(totalPages, start + 2); index += 1) {
    pages.push(index);
  }

  return (
    <nav className="flex items-center gap-1" aria-label="Pagination">
      <Button asChild variant="ghost" size="icon-sm" disabled={page <= 1}>
        {page <= 1 ? (
          <span aria-hidden>
            <ArrowLeft className="size-3.5" />
          </span>
        ) : (
          <Link href={href(page - 1)} aria-label="Previous page">
            <ArrowLeft className="size-3.5" />
          </Link>
        )}
      </Button>
      {pages.map((target) => (
        <Link
          key={target}
          href={href(target)}
          className={`focus-ring inline-flex size-7 items-center justify-center rounded-md text-[13px] ${
            target === page ? "bg-paper-deep font-medium text-ink-soft" : "text-muted hover:bg-surface"
          }`}
          aria-current={target === page ? "page" : undefined}
        >
          {target}
        </Link>
      ))}
      <Button asChild variant="ghost" size="icon-sm" disabled={page >= totalPages}>
        {page >= totalPages ? (
          <span aria-hidden>
            <ArrowRight className="size-3.5" />
          </span>
        ) : (
          <Link href={href(page + 1)} aria-label="Next page">
            <ArrowRight className="size-3.5" />
          </Link>
        )}
      </Button>
    </nav>
  );
}
