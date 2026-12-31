import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { DocumentTable } from "@/components/app/document-table";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState, Alert } from "@/components/ui/primitives";
import { DocumentFilters } from "./document-filters";
import { filterKeys } from "./filter-keys";
import { serverApi } from "@/lib/api/server";
import type { PaginatedDocuments } from "@/lib/api/types";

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

  const search = first(params.search);

  return (
    <div className="space-y-6">
      <PageHeader title={search ? `“${search}”` : "Documents"} />

      <Suspense fallback={<div className="h-[92px]" />}>
        <DocumentFilters />
      </Suspense>

      {error ? (
        <Alert tone="danger" title="Could not load documents">
          {error}
        </Alert>
      ) : null}

      {!error && data && data.items.length === 0 ? (
        data.total > 0 ? (
          <EmptyState title="That is the end of the list" action={<ToLibrary>First page</ToLibrary>} />
        ) : hasFilters ? (
          <EmptyState title="Nothing matches" action={<ToLibrary>Show all documents</ToLibrary>} />
        ) : (
          <EmptyState
            title="No documents yet"
            action={
              <Button asChild>
                <Link href="/app/documents/upload">Upload your first document</Link>
              </Button>
            }
          />
        )
      ) : null}

      {data && data.items.length > 0 ? (
        <>
          <DocumentTable documents={data.items} caption="Documents" />
          <div className="flex min-h-9 items-center justify-between gap-3">
            <p className="numeric text-[13.5px] text-muted">
              {data.total_pages > 1
                ? `${(data.page - 1) * data.page_size + 1}–${Math.min(data.page * data.page_size, data.total)} of ${data.total}`
                : `${data.total} document${data.total === 1 ? "" : "s"}`}
            </p>
            <Pagination page={data.page} totalPages={data.total_pages} params={params} />
          </div>
        </>
      ) : null}
    </div>
  );
}

function ToLibrary({ children }: { children: React.ReactNode }) {
  return (
    <Button asChild variant="secondary">
      <Link href="/app/documents">{children}</Link>
    </Button>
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
