import { LocalTime } from "@/components/local-time";
import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CopyCheck,
  FileStack,
  Plus,
  Upload,
} from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { DocumentChecks, DocumentStatus, FileTypeIcon } from "@/components/app/status-badges";
import { Button } from "@/components/ui/button";
import { EmptyState, Alert } from "@/components/ui/primitives";
import { DocumentFilters } from "./document-filters";
import { filterKeys } from "./filter-keys";
import { serverApi } from "@/lib/api/server";
import type { PaginatedDocuments } from "@/lib/api/types";
import { formatDate, formatMoney } from "@/lib/utils";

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
        actions={
          <Button asChild>
            <Link href="/app/documents/upload">
              <Plus /> Upload
            </Link>
          </Button>
        }
      />

      <Suspense fallback={<div className="skeleton h-[88px] rounded-xl" />}>
        <DocumentFilters />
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
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <ul className="divide-y divide-line md:hidden">
              {data.items.map((document) => (
                <li key={document.id} className="row-link flex items-start gap-3 px-4 py-3.5">
                  <FileTypeIcon filename={document.filename} />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <Link
                        href={`/app/documents/${document.id}`}
                        className="row-target truncate text-[14px] font-medium text-ink"
                      >
                        {document.filename}
                      </Link>
                      <span className="numeric shrink-0 text-[14px] font-medium text-ink">
                        {formatMoney(document.total_amount, document.currency)}
                      </span>
                    </div>
                    <p className="truncate text-[13px] text-muted">
                      {document.vendor_name ?? document.document_type_label}
                      {document.document_number ? `, ${document.document_number}` : ""}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <DocumentStatus document={document} />
                      <DocumentChecks document={document} />
                      <Duplicates count={document.duplicate_count} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[700px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line text-[12.5px] text-muted">
                    <th className="py-2.5 pl-5 pr-3 font-medium">Document</th>
                    <th className="hidden px-3 py-2.5 font-medium xl:table-cell">Type</th>
                    <th className="hidden px-3 py-2.5 font-medium xl:table-cell">Dated</th>
                    <th className="px-3 py-2.5 text-right font-medium">Total</th>
                    <th className="py-2.5 pl-6 pr-3 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Checks</th>
                    <th className="py-2.5 pl-3 pr-5 text-right font-medium">Received</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.items.map((document) => (
                    <tr key={document.id} className="row-link transition-colors hover:bg-surface-muted">
                      <td className="w-full max-w-0 py-2.5 pl-5 pr-3">
                        <div className="flex items-center gap-3">
                          <FileTypeIcon filename={document.filename} />
                          <div className="min-w-0">
                            <Link
                              href={`/app/documents/${document.id}`}
                              className="row-target block truncate text-[14px] font-medium text-ink"
                            >
                              {document.filename}
                            </Link>
                            <p className="truncate text-[12.5px] text-muted">
                              {document.vendor_name ?? "Vendor not found"}
                              {document.document_number ? `, ${document.document_number}` : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="hidden whitespace-nowrap px-3 py-2.5 text-[13px] text-muted xl:table-cell">
                        {document.document_type_label}
                      </td>
                      <td className="numeric hidden whitespace-nowrap px-3 py-2.5 text-[13px] text-muted xl:table-cell">
                        {formatDate(document.document_date)}
                      </td>
                      <td className="numeric whitespace-nowrap px-3 py-2.5 text-right text-[13.5px] font-medium text-ink">
                        {formatMoney(document.total_amount, document.currency)}
                      </td>
                      <td className="py-2.5 pl-6 pr-3">
                        <DocumentStatus document={document} />
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="flex items-center gap-3">
                          <DocumentChecks document={document} />
                          <Duplicates count={document.duplicate_count} />
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-2.5 pl-3 pr-5 text-right text-[12.5px] text-muted">
                        <LocalTime value={document.created_at} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-3 border-t border-line px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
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
      ) : null}
    </div>
  );
}

function Duplicates({ count }: { count: number }) {
  if (count === 0) return null;
  const label = `${count} possible duplicate${count === 1 ? "" : "s"}`;
  return (
    <span className="inline-flex items-center gap-1 text-[13px] text-warning" title={label}>
      <CopyCheck className="size-3.5" aria-hidden />
      <span aria-hidden>{count}</span>
      <span className="sr-only">{label}</span>
    </span>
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
