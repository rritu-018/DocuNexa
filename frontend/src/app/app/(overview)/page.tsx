import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { Desk } from "@/components/app/desk";
import { DocumentTable, documentName } from "@/components/app/document-table";
import { SectionTitle } from "@/components/app/page-header";
import { issueText } from "@/components/app/status-badges";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { DashboardResponse, DocumentListItem, ReviewQueue } from "@/lib/api/types";
import { cn, formatDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "Home" };

/** How many sheets lie on the desk. The rest are one click away. */
const SHEETS = 3;

export default async function HomePage() {
  let dashboard: DashboardResponse | null = null;
  let queue: ReviewQueue | null = null;
  let error: string | null = null;
  try {
    [dashboard, queue] = await Promise.all([
      serverApi<DashboardResponse>("/api/v1/dashboard?days=30"),
      serverApi<ReviewQueue>(`/api/v1/review?page_size=${SHEETS}`),
    ]);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load your documents.";
  }

  if (!dashboard || !queue) {
    return (
      <Desk>
        <h1 className="desk-title pb-10">Home</h1>
        <div className="rounded-xl bg-paper">
          <Alert tone="danger" title="Could not load your documents">
            {error}
          </Alert>
        </div>
        <div className="h-28" />
      </Desk>
    );
  }

  const { metrics, recent_documents } = dashboard;
  const sheets = queue.items.slice(0, SHEETS);
  const first = sheets[0];
  const onDesk = new Set(sheets.map((sheet) => sheet.id));
  // What lies on the desk is not listed a second time below it.
  const recent = recent_documents.filter((document) => !onDesk.has(document.id)).slice(0, 6);
  const empty = metrics.total_documents === 0;

  return (
    <>
      <Desk>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div>
            <h1 className="desk-title">
              {empty
                ? "Add your first document"
                : queue.total > 0
                  ? `${queue.total} to review`
                  : "Nothing to review"}
            </h1>
            {metrics.pending_duplicates > 0 || metrics.failed_processing > 0 ? (
              <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[15px] font-medium text-ink-soft">
                {metrics.pending_duplicates > 0 ? (
                  <DeskLink href="/app/duplicates">
                    {metrics.pending_duplicates} possible duplicate{metrics.pending_duplicates === 1 ? "" : "s"}
                  </DeskLink>
                ) : null}
                {metrics.failed_processing > 0 ? (
                  <DeskLink href="/app/documents?processing=failed">
                    {metrics.failed_processing} could not be read
                  </DeskLink>
                ) : null}
              </p>
            ) : null}
          </div>
          {first ? (
            <Button asChild size="lg">
              <Link href={`/app/documents/${first.id}`}>
                Start reviewing <ArrowRight />
              </Link>
            </Button>
          ) : null}
        </div>

        <ul className="no-scrollbar -mx-4 mt-9 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-10 pt-2 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-4 lg:gap-5 lg:overflow-visible lg:px-0 lg:pb-6">
          {sheets.map((document) => (
            <li key={document.id} className="w-60 shrink-0 snap-start lg:w-auto">
              <Sheet document={document} />
            </li>
          ))}
          <li
            className={cn(
              "w-60 shrink-0 snap-start lg:w-auto",
              sheets.length === 0 && "w-full lg:col-span-2",
            )}
          >
            <Link
              href="/app/documents/upload"
              className="focus-ring group flex h-68 flex-col items-center justify-center gap-3 rounded-md border-2 border-dashed border-day-ink/45 bg-fog/55 px-6 text-center text-day-ink backdrop-blur-md transition-colors hover:border-day-ink hover:bg-fog/75"
            >
              <Plus className="size-7" strokeWidth={1.75} aria-hidden />
              <span className="text-[15px] font-semibold">Add a document</span>
              <span className="hidden text-[13.5px] leading-snug text-day-soft lg:block">
                or drop a file anywhere
              </span>
            </Link>
          </li>
        </ul>
      </Desk>

      <div className="mx-auto w-full max-w-[1160px] px-4 pt-4 sm:px-6 lg:px-10 lg:pt-8">
        {recent.length > 0 ? (
          <section className="space-y-4">
            <SectionTitle
              action={
                <Link href="/app/documents" className="focus-ring rounded text-[14px] font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline">
                  All documents
                </Link>
              }
            >
              Recent
            </SectionTitle>
            <DocumentTable documents={recent} caption="Recent documents" />
          </section>
        ) : null}
        <p className="pt-10 text-[12px] text-muted">
          Photo:{" "}
          <a href="https://commons.wikimedia.org/wiki/File:Vallee-brouillard.jpg" className="hover:underline">
            Thomas Bresson
          </a>
          ,{" "}
          <a href="https://creativecommons.org/licenses/by/3.0/" className="hover:underline">
            CC BY 3.0
          </a>
        </p>
      </div>
    </>
  );
}

function DeskLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="focus-ring rounded underline decoration-day-ink/35 underline-offset-4 hover:text-ink hover:decoration-day-ink">
      {children}
    </Link>
  );
}

/** A document that waits, as the piece of paper it is. */
function Sheet({ document }: { document: DocumentListItem }) {
  const issues = issueText(document);
  return (
    <Link href={`/app/documents/${document.id}`} className="sheet-link focus-ring group block rounded-md">
      <span className="sheet relative flex h-68 flex-col rounded-md p-5">
        <span className="pr-7 text-[13px] text-well-muted">{document.document_type_label}</span>
        <span className="mt-1.5 line-clamp-2 break-words font-display text-[1.3rem] leading-[1.2]">
          {documentName(document)}
        </span>
        <span className="mt-1.5 truncate text-[13px] text-well-muted">
          {document.document_number ?? formatDate(document.document_date, "")}
        </span>
        <span className="mt-auto">
          {issues ? (
            <span className="sheet-mark text-[13.5px] font-medium">{issues}</span>
          ) : null}
          <span className="numeric mt-3 block truncate border-t border-well-ink/15 pt-3 font-display text-[1.35rem]">
            {document.total_amount ? formatMoney(document.total_amount, document.currency) : "No total"}
          </span>
        </span>
      </span>
    </Link>
  );
}
