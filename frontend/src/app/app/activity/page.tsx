import { LocalTime } from "@/components/local-time";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  CopyCheck,
  Download,
  History,
  LogIn,
  LogOut,
  Pencil,
  RefreshCw,
  ScanLine,
  Settings,
  ShieldAlert,
  Trash2,
  UploadCloud,
  Users,
  XCircle,
} from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, EmptyState } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { ActivityResponse, AuditEvent } from "@/lib/api/types";
import { cn, humanizeAction } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Activity" };

const PAGE_SIZE = 50;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ActivityPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(first(params.page) ?? "1", 10) || 1);
  const offset = (page - 1) * PAGE_SIZE;

  let activity: ActivityResponse | null = null;
  let error: string | null = null;
  try {
    activity = await serverApi<ActivityResponse>(
      `/api/v1/activity?limit=${PAGE_SIZE}&offset=${offset}`,
    );
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load the activity log.";
  }

  const events = activity?.items ?? [];
  const hasMore = events.length === PAGE_SIZE;
  const groups = groupByDay(events);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Activity"
        description="Everything people and DocuNexa did here. Events cannot be edited or deleted."
      />

      {error ? (
        <Alert tone="danger" title="Could not load the activity log">
          {error}
        </Alert>
      ) : null}

      {activity ? (
        <>
          {events.length === 0 ? (
            <EmptyState
              icon={<History />}
              title={page > 1 ? "No further activity" : "No activity recorded yet"}
              description={
                page > 1
                  ? "This page is past the end of the log."
                  : "Sign in, upload a document, or make a review decision and it will appear here."
              }
              action={
                page > 1 ? (
                  <Button asChild variant="secondary">
                    <Link href="/app/activity">First page</Link>
                  </Button>
                ) : (
                  <Button asChild>
                    <Link href="/app/documents/upload">
                      <UploadCloud /> Upload a document
                    </Link>
                  </Button>
                )
              }
            />
          ) : (
            <div className="space-y-6">
              {groups.map((group) => (
                <section key={group.day}>
                  <h2 className="mb-2 text-[13.5px] font-semibold text-ink">{group.label}</h2>
                  <Card>
                    <ol className="divide-y divide-line">
                      {group.events.map((event) => (
                        <ActivityRow key={event.id} event={event} />
                      ))}
                    </ol>
                  </Card>
                </section>
              ))}
            </div>
          )}

          {events.length > 0 ? (
            <div className="flex items-center justify-between">
              <p className="text-[12.5px] text-muted">
                Showing events {offset + 1}–{offset + events.length}
              </p>
              <nav className="flex items-center gap-2" aria-label="Activity pagination">
                <Button asChild variant="secondary" size="sm" disabled={page <= 1}>
                  {page <= 1 ? (
                    <span aria-hidden>
                      <ArrowLeft /> Newer
                    </span>
                  ) : (
                    <Link href={`/app/activity?page=${page - 1}`}>
                      <ArrowLeft /> Newer
                    </Link>
                  )}
                </Button>
                <Button asChild variant="secondary" size="sm" disabled={!hasMore}>
                  {hasMore ? (
                    <Link href={`/app/activity?page=${page + 1}`}>
                      Older <ArrowRight />
                    </Link>
                  ) : (
                    <span aria-hidden>
                      Older <ArrowRight />
                    </span>
                  )}
                </Button>
              </nav>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function ActivityRow({ event }: { event: AuditEvent }) {
  const href = entityHref(event);
  const reason =
    typeof event.metadata?.reason === "string"
      ? event.metadata.reason
      : typeof event.metadata?.override_reason === "string"
        ? event.metadata.override_reason
        : null;
  const detail = detailLine(event);

  return (
    <li
      className={cn(
        "flex items-start gap-3 px-5 py-2.5 text-[13px]",
        href && "row-link transition-colors hover:bg-surface-muted",
      )}
    >
      <span className="mt-0.5 shrink-0 text-muted [&_svg]:size-4" aria-hidden>
        {actionIcon(event.action)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {href ? (
            <Link href={href} className="row-target text-[14px] font-medium text-ink">
              {humanizeAction(event.action)}
            </Link>
          ) : (
            <span className="text-[14px] font-medium text-ink">{humanizeAction(event.action)}</span>
          )}
          {detail}
        </div>
        {reason ? <p className="mt-1 leading-relaxed text-ink-soft">“{reason}”</p> : null}
        <p className="text-muted sm:hidden">
          {event.actor_name ?? "System"}, <LocalTime value={event.created_at} />
        </p>
      </div>
      <span className="hidden w-40 shrink-0 truncate pt-px text-muted sm:block">{event.actor_name ?? "System"}</span>
      <span className="hidden w-32 shrink-0 pt-px text-right text-muted sm:block">
        <LocalTime value={event.created_at} />
      </span>
    </li>
  );
}

function detailLine(event: AuditEvent) {
  const metadata = event.metadata ?? {};
  const pieces: ReactNode[] = [];

  if (typeof metadata.waived_count === "number" && metadata.waived_count > 0) {
    pieces.push(
      <Badge key="waived" variant="warning">
        {metadata.waived_count} critical waived
      </Badge>,
    );
  }
  if (typeof metadata.from === "string" && typeof metadata.to === "string") {
    pieces.push(
      <span key="role" className="inline-flex items-center gap-1">
        <Badge variant="outline" className="capitalize">{metadata.from}</Badge>
        <ArrowRight className="size-3 text-muted" />
        <Badge variant="outline" className="capitalize">{metadata.to}</Badge>
      </span>,
    );
  }
  if (typeof metadata.status === "string") {
    pieces.push(
      <Badge key="status" variant="outline" className="capitalize">
        {metadata.status.replace(/_/g, " ")}
      </Badge>,
    );
  }
  if (typeof metadata.format === "string") {
    pieces.push(
      <Badge key="format" variant="outline" className="uppercase">
        {metadata.format}
      </Badge>,
    );
  }
  if (typeof metadata.role === "string" && typeof metadata.to !== "string") {
    pieces.push(
      <Badge key="member-role" variant="outline" className="capitalize">
        {metadata.role}
      </Badge>,
    );
  }
  if (Array.isArray(metadata.changed) && metadata.changed.length > 0) {
    pieces.push(
      <span key="changed" className="text-muted">
        changed: {metadata.changed.map((item) => String(item)).join(", ")}
      </span>,
    );
  }
  if (typeof metadata.field_key === "string") {
    pieces.push(
      <span key="field" className="font-mono text-[12px] text-muted">
        {metadata.field_key}
      </span>,
    );
  }
  if (typeof metadata.override === "boolean" && metadata.override === true) {
    pieces.push(
      <Badge key="override" variant="danger">
        override
      </Badge>,
    );
  }

  return pieces.length > 0 ? pieces : null;
}

function entityHref(event: AuditEvent) {
  if (!event.entity_id) return null;
  switch (event.entity_type) {
    case "document":
      return `/app/documents/${event.entity_id}`;
    case "duplicate":
      return "/app/duplicates";
    case "export":
      return "/app/exports";
    case "member":
      return "/app/settings/members";
    case "workspace":
      return "/app/settings";
    default:
      return null;
  }
}

function actionIcon(action: string) {
  if (action.startsWith("auth.login")) return <LogIn />;
  if (action.startsWith("auth.logout")) return <LogOut />;
  if (action.startsWith("document.uploaded")) return <UploadCloud />;
  if (action.startsWith("processing.failed")) return <AlertTriangle />;
  if (action.startsWith("processing.")) return <ScanLine />;
  if (action.startsWith("review.approved")) return <BadgeCheck />;
  if (action.startsWith("review.rejected")) return <XCircle />;
  if (action.includes("correction") || action.includes("field")) return <Pencil />;
  if (action.includes("validation_rerun")) return <RefreshCw />;
  if (action.includes("critical_override")) return <ShieldAlert />;
  if (action.startsWith("document.deleted")) return <Trash2 />;
  if (action.startsWith("duplicate.")) return <CopyCheck />;
  if (action.startsWith("export.")) return <Download />;
  if (action.startsWith("settings.")) return <Settings />;
  if (action.startsWith("member.")) return <Users />;
  if (action.startsWith("workspace.")) return <Building2 />;
  return <History />;
}

function groupByDay(events: AuditEvent[]) {
  const groups: { day: string; label: string; events: AuditEvent[] }[] = [];
  for (const event of events) {
    const date = new Date(event.created_at);
    const day = Number.isNaN(date.getTime()) ? event.created_at.slice(0, 10) : toDayKey(date);
    const label = Number.isNaN(date.getTime())
      ? event.created_at.slice(0, 10)
      : date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    const existing = groups[groups.length - 1];
    if (existing && existing.day === day) existing.events.push(event);
    else groups.push({ day, label, events: [event] });
  }
  return groups;
}

function toDayKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
