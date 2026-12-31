import { LocalTime } from "@/components/local-time";
import Link from "next/link";
import { ChevronRight, Plus, ScanLine, Upload } from "lucide-react";
import { DuplicatesGlyph, FailedGlyph, ReviewGlyph, type GlyphIcon } from "@/components/app/glyphs";
import { PageHeader, SectionHeading } from "@/components/app/page-header";
import { DocumentStatus, FileTypeIcon } from "@/components/app/status-badges";
import { TrendChart } from "@/components/app/trend-chart";
import { processingTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, EmptyState } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { AuditEvent, DashboardMetrics, DashboardResponse, StatusCount } from "@/lib/api/types";
import { formatMoney, humanizeAction } from "@/lib/utils";

export const metadata = { title: "Overview" };

const STATUS_FILL: Partial<Record<ReturnType<typeof processingTone>, string>> = {
  success: "bg-chart-2",
  warning: "bg-warning-fill",
  danger: "bg-danger",
  info: "bg-chart-1",
};

function statusFill(status: string) {
  return STATUS_FILL[processingTone(status)] ?? "bg-muted";
}

function plural(count: number, one: string, many = `${one}s`) {
  return count === 1 ? one : many;
}

export default async function DashboardPage() {
  let dashboard: DashboardResponse | null = null;
  let error: string | null = null;
  try {
    dashboard = await serverApi<DashboardResponse>("/api/v1/dashboard?days=30");
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load the dashboard.";
  }

  if (!dashboard) {
    return (
      <div className="space-y-6">
        <PageHeader title="Overview" />
        <Alert tone="danger" title="Dashboard unavailable">
          {error}
        </Alert>
      </div>
    );
  }

  const { metrics, trend, status_distribution, recent_documents, recent_activity, days } = dashboard;
  const uploaded = trend.reduce((sum, point) => sum + point.uploaded, 0);
  const approved = trend.reduce((sum, point) => sum + point.approved, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Overview"
        actions={
          <Button asChild>
            <Link href="/app/documents/upload">
              <Plus /> Upload
            </Link>
          </Button>
        }
      />

      {metrics.total_documents === 0 ? (
        <EmptyState
          icon={<ScanLine />}
          title="No documents yet"
          description="Upload any file and say what you want from it. DocuNexa starts reading straight away."
          action={
            <Button asChild>
              <Link href="/app/documents/upload">
                <Upload /> Upload your first document
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <NeedsYou metrics={metrics} />
            <DocumentsByStatus metrics={metrics} statuses={status_distribution} />
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
            <Card>
              <div className="px-5 pb-3 pt-4">
                <SectionHeading title="Recent documents" action={<ViewAll href="/app/documents" />} />
              </div>
              <ul className="divide-y divide-line border-t border-line">
                {recent_documents.slice(0, 6).map((document) => (
                  <li
                    key={document.id}
                    className="row-link grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-5 py-2.5 transition-colors hover:bg-surface-muted sm:grid-cols-[minmax(0,1fr)_auto_150px_110px]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <FileTypeIcon filename={document.filename} />
                      <div className="min-w-0">
                        <Link
                          href={`/app/documents/${document.id}`}
                          className="row-target block truncate text-[14px] font-medium text-ink"
                        >
                          {document.vendor_name ?? document.filename}
                        </Link>
                        <p className="truncate text-[12.5px] text-muted">
                          {document.document_type_label}
                          {document.document_number ? `, ${document.document_number}` : ""}
                        </p>
                      </div>
                    </div>
                    <span className="numeric text-right text-[13.5px] font-medium text-ink">
                      {formatMoney(document.total_amount, document.currency)}
                    </span>
                    <span className="hidden pl-4 sm:block">
                      <DocumentStatus document={document} />
                    </span>
                    <span className="hidden text-right text-[12.5px] text-muted sm:block">
                      <LocalTime value={document.created_at} />
                    </span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <div className="px-5 pb-3 pt-4">
                <SectionHeading title="Activity" action={<ViewAll href="/app/activity" />} />
              </div>
              <ul className="space-y-3.5 border-t border-line px-5 py-4">
                {collapseRepeats(recent_activity)
                  .slice(0, 6)
                  .map(({ event, times }) => (
                    <li key={event.id}>
                      <p className="flex items-baseline justify-between gap-3 text-[13.5px] text-ink">
                        {humanizeAction(event.action)}
                        {times > 1 ? <span className="numeric text-[12.5px] text-muted">{times} times</span> : null}
                      </p>
                      <p className="truncate text-[12.5px] text-muted">
                        {event.actor_name ?? "System"}, <LocalTime value={event.created_at} />
                      </p>
                    </li>
                  ))}
                {recent_activity.length === 0 ? (
                  <li className="py-4 text-center text-[13px] text-muted">No activity recorded yet.</li>
                ) : null}
              </ul>
            </Card>
          </div>

          <Card className="px-5 pb-3 pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
              <h2 className="text-[14.5px] font-semibold text-ink">Last {days} days</h2>
              <p className="flex items-center gap-5 text-[13px] text-muted">
                <span className="flex items-center gap-2">
                  <span className="size-2 rounded-[2.5px] bg-chart-1" />
                  <span>
                    <span className="numeric font-semibold text-ink">{uploaded}</span> uploaded
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="size-2 rounded-[2.5px] bg-chart-2" />
                  <span>
                    <span className="numeric font-semibold text-ink">{approved}</span> approved
                  </span>
                </span>
              </p>
            </div>
            <div className="mt-4">
              <TrendChart data={trend} />
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function ViewAll({ href }: { href: string }) {
  return (
    <Link href={href} className="focus-ring rounded text-[13px] font-medium text-accent hover:underline">
      View all
    </Link>
  );
}

/** Everything that waits on a person, as the links that deal with it. */
function NeedsYou({ metrics }: { metrics: DashboardMetrics }) {
  const items: { icon: GlyphIcon; count: number; label: string; href: string }[] = [
    {
      icon: ReviewGlyph,
      count: metrics.pending_review,
      label: `${plural(metrics.pending_review, "document")} to review`,
      href: "/app/review",
    },
    {
      icon: DuplicatesGlyph,
      count: metrics.pending_duplicates,
      label: `possible ${plural(metrics.pending_duplicates, "duplicate")}`,
      href: "/app/duplicates",
    },
    {
      icon: FailedGlyph,
      count: metrics.failed_processing,
      label: `${plural(metrics.failed_processing, "file")} could not be read`,
      href: "/app/documents?processing=failed",
    },
  ].filter((item) => item.count > 0);

  return (
    <Card className="flex flex-col">
      <h2 className="px-5 pb-3 pt-4 text-[14.5px] font-semibold text-ink">Needs you</h2>
      {items.length > 0 ? (
        <ul className="flex flex-1 flex-col divide-y divide-line border-t border-line">
          {items.map((item) => (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                className="focus-ring group flex h-full min-h-14 items-center gap-3.5 px-5 -outline-offset-2! transition-colors hover:bg-surface-muted"
              >
                <item.icon className="text-ink-soft [--glyph-cell:var(--warning-fill)]" />
                <span className="flex-1 text-[14px] text-ink-soft">
                  <span className="numeric font-semibold text-ink">{item.count}</span> {item.label}
                </span>
                <ChevronRight className="size-4 text-muted transition-colors group-hover:text-ink" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex flex-1 items-center border-t border-line px-5 py-6 text-[14px] text-muted">
          Nothing is waiting. New uploads that need checking appear here.
        </p>
      )}
    </Card>
  );
}

function DocumentsByStatus({ metrics, statuses }: { metrics: DashboardMetrics; statuses: StatusCount[] }) {
  const present = statuses.filter((status) => status.count > 0);
  const seconds =
    metrics.avg_processing_ms && metrics.avg_processing_ms > 0
      ? `${(metrics.avg_processing_ms / 1000).toFixed(1)} s`
      : null;

  return (
    <Card className="flex flex-col justify-between gap-6 p-5">
      <p className="flex items-baseline gap-2.5">
        <span className="numeric font-display text-[2.5rem] leading-none text-ink">{metrics.total_documents}</span>
        <span className="text-[14px] text-muted">
          {plural(metrics.total_documents, "document")}, {metrics.approved_documents} approved
        </span>
      </p>

      <div>
        {/* The outline of the logo: square on the left, round on the right. */}
        <div className="flex h-7 gap-1 overflow-hidden rounded-l-md rounded-r-[14px]" aria-hidden>
          {present.map((status) => (
            <span
              key={status.status}
              title={`${status.label}: ${status.count}`}
              className={`min-w-1.5 ${statusFill(status.status)}`}
              style={{ flexGrow: status.count, flexBasis: 0 }}
            />
          ))}
        </div>
        <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          {present.map((status) => (
            <li key={status.status} className="flex items-center gap-2 text-[13px] text-muted">
              <span className={`size-2 rounded-[2.5px] ${statusFill(status.status)}`} aria-hidden />
              <span>
                <span className="numeric font-semibold text-ink">{status.count}</span> {status.label}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <p className="text-[13px] text-muted">
        {metrics.active_processing > 0
          ? `Reading ${metrics.active_processing} ${plural(metrics.active_processing, "file")} now. `
          : "No files are being read right now. "}
        {seconds ? `A file takes ${seconds} on average.` : null}
      </p>
    </Card>
  );
}

/** Ten uploads in a row by one person read as one line, not ten. */
function collapseRepeats(events: AuditEvent[]) {
  const rows: { event: AuditEvent; times: number }[] = [];
  for (const event of events) {
    const last = rows[rows.length - 1];
    if (last && last.event.action === event.action && last.event.actor_name === event.actor_name) last.times += 1;
    else rows.push({ event, times: 1 });
  }
  return rows;
}
