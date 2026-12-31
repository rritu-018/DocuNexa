import { LocalTime } from "@/components/local-time";
import Link from "next/link";
import { ArrowRight, CheckCircle2, FileStack, Search } from "lucide-react";
import { PageHeader, SectionHeading } from "@/components/app/page-header";
import { DocumentChecks, DocumentStatus, FileTypeIcon } from "@/components/app/status-badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Alert, EmptyState } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { ReviewQueue } from "@/lib/api/types";
import { formatDate, formatMoney } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Review queue" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ReviewPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const search = first(params.search)?.trim() ?? "";
  const query = new URLSearchParams({ page_size: "50" });
  if (search) query.set("search", search);

  let queue: ReviewQueue | null = null;
  let error: string | null = null;
  try {
    queue = await serverApi<ReviewQueue>(`/api/v1/review?${query.toString()}`);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load the review queue.";
  }

  const focus = queue?.items[0] ?? null;
  const remaining = queue?.items.slice(1) ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Review"
        description="Compare each document with its data, fix what is wrong, then approve or reject it."
        actions={
          <form action="/app/review" method="get" role="search" className="flex items-center gap-2 sm:w-80">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
              <Input
                name="search"
                defaultValue={search}
                placeholder="Search the queue"
                className="h-10 border-line pl-9 text-[13.5px]"
                aria-label="Search the review queue"
                enterKeyHint="search"
              />
            </div>
            {search ? (
              <Button asChild variant="ghost">
                <Link href="/app/review">Clear</Link>
              </Button>
            ) : null}
          </form>
        }
      />

      {error ? (
        <Alert tone="danger" title="Could not load the queue">
          {error}
        </Alert>
      ) : null}

      {queue ? (
        <>
          {focus ? (
            <Card>
              <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-4">
                  <FileTypeIcon filename={focus.filename} className="h-12 w-10.5 text-[12px]" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-warning">Next to review</p>
                    <h2 className="mt-0.5 truncate font-display text-[1.375rem] font-semibold! leading-8 text-ink">
                      {focus.vendor_name ?? focus.filename}
                    </h2>
                    <p className="text-[13.5px] text-muted">
                      {[
                        focus.document_type_label,
                        focus.document_number,
                        focus.document_date ? formatDate(focus.document_date) : null,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center justify-between gap-6">
                  <span className="numeric font-display text-[1.375rem] text-ink">
                    {formatMoney(focus.total_amount, focus.currency)}
                  </span>
                  <Button asChild>
                    <Link href={`/app/documents/${focus.id}`}>Open</Link>
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line px-5 py-3">
                <DocumentStatus document={focus} />
                <DocumentChecks document={focus} />
                {focus.critical_count > 0 ? (
                  <span className="text-[13px] text-muted">Critical issues block approval</span>
                ) : null}
                {focus.duplicate_count > 0 ? (
                  <Link href="/app/duplicates" className="text-[13px] text-warning hover:underline">
                    {focus.duplicate_count} possible duplicate{focus.duplicate_count === 1 ? "" : "s"}
                  </Link>
                ) : null}
                <span className="text-[13px] text-muted sm:ml-auto">
                  Received <LocalTime value={focus.created_at} />
                  {focus.uploaded_by_name ? ` from ${focus.uploaded_by_name}` : ""}
                </span>
              </div>
            </Card>
          ) : (
            <EmptyState
              icon={search ? <Search /> : <CheckCircle2 />}
              title={search ? "No cases match this search" : "The queue is clear"}
              description={
                search
                  ? "Try a different vendor, document number or filename."
                  : "Every processed document has a decision, or nothing needs review right now. New uploads land here automatically."
              }
              action={
                search ? (
                  <Button asChild variant="secondary">
                    <Link href="/app/review">Clear search</Link>
                  </Button>
                ) : (
                  <Button asChild>
                    <Link href="/app/documents">
                      <FileStack /> Browse the library
                    </Link>
                  </Button>
                )
              }
            />
          )}

          {remaining.length > 0 ? (
            <Card>
              <div className="px-5 pb-3 pt-4">
                <SectionHeading
                  title={`${remaining.length} more waiting`}
                  action={
                    <Link
                      href="/app/documents?needs_review=true"
                      className="focus-ring rounded text-[13px] font-medium text-accent hover:underline"
                    >
                      See in Documents
                    </Link>
                  }
                />
              </div>
              <ul className="divide-y divide-line border-t border-line">
                {remaining.map((item) => (
                  <li
                    key={item.id}
                    className="row-link grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-5 py-2.5 transition-colors hover:bg-surface-muted md:grid-cols-[minmax(0,1fr)_auto_150px_130px_110px]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <FileTypeIcon filename={item.filename} />
                      <div className="min-w-0">
                        <Link
                          href={`/app/documents/${item.id}`}
                          className="row-target block truncate text-[14px] font-medium text-ink"
                        >
                          {item.vendor_name ?? item.filename}
                        </Link>
                        <p className="truncate text-[12.5px] text-muted">
                          {item.document_type_label}
                          {item.document_number ? `, ${item.document_number}` : ""}
                        </p>
                      </div>
                    </div>
                    <span className="numeric text-right text-[13.5px] font-medium text-ink">
                      {formatMoney(item.total_amount, item.currency)}
                    </span>
                    <span className="pl-11 md:pl-4">
                      <DocumentStatus document={item} />
                    </span>
                    <span className="text-right md:text-left">
                      <DocumentChecks document={item} />
                    </span>
                    <span className="hidden text-right text-[12.5px] text-muted md:block">
                      <LocalTime value={item.created_at} />
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {queue.failed > 0 ? (
            <p className="px-1 text-[13px] text-muted">
              {queue.failed} file{queue.failed === 1 ? "" : "s"} could not be read, so there is nothing to review.{" "}
              <Link
                href="/app/documents?processing=failed"
                className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
              >
                Open to try again <ArrowRight className="size-3" />
              </Link>
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
