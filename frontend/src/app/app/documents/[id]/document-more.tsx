import { ChevronRight } from "lucide-react";
import { LocalTime } from "@/components/local-time";
import type { AuditEvent, DocumentDetail, LineItem } from "@/lib/api/types";
import { formatFileSize, humanizeAction, shortId } from "@/lib/utils";

/** What is not needed for the decision, one line each until opened. */
function Fold({
  title,
  count,
  open,
  children,
}: {
  title: string;
  count?: number;
  open?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="group/fold border-t border-line" open={open}>
      <summary className="focus-ring flex cursor-pointer list-none items-center gap-2 rounded-lg py-3.5 text-[15px] font-medium text-ink-soft hover:text-ink [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 text-muted transition-transform group-open/fold:rotate-90" aria-hidden />
        {title}
        {count ? <span className="numeric font-normal text-muted">{count}</span> : null}
      </summary>
      <div className="pb-5 pl-6">{children}</div>
    </details>
  );
}

export function DocumentMore({ detail }: { detail: DocumentDetail }) {
  return (
    <div className="border-b border-line">
      {detail.line_items.length > 0 ? (
        <Fold title="Line items" count={detail.line_items.length} open>
          <LineItems items={detail.line_items} />
        </Fold>
      ) : null}
      <Fold title="History" count={detail.activity.length}>
        <History events={detail.activity} />
      </Fold>
      <Fold title="File details">
        <FileDetails detail={detail} />
      </Fold>
    </div>
  );
}

function LineItems({ items }: { items: LineItem[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[330px] text-left text-[14px]">
        <thead className="text-[13px] text-muted">
          <tr>
            <th className="pb-2 pr-3 font-normal">Item</th>
            <th className="pb-2 pr-3 text-right font-normal">Quantity</th>
            <th className="pb-2 pr-3 text-right font-normal">Price</th>
            <th className="pb-2 text-right font-normal">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line border-t border-line">
          {items.map((item) => (
            <tr key={item.id} className="align-top">
              <td className="py-2 pr-3 text-ink">{item.description}</td>
              <td className="numeric py-2 pr-3 text-right text-muted">{item.quantity ?? "—"}</td>
              <td className="numeric py-2 pr-3 text-right text-muted">{item.unit_price ?? "—"}</td>
              <td className="numeric py-2 text-right text-ink">{item.line_total ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function History({ events }: { events: AuditEvent[] }) {
  if (events.length === 0) return <p className="text-[14px] text-muted">Nothing yet.</p>;
  return (
    <ol className="space-y-3.5">
      {events.map((event) => {
        const metadata = event.metadata ?? {};
        const reason = [metadata.reason, metadata.override_reason, metadata.note].find(
          (value): value is string => typeof value === "string" && value !== "",
        );
        const waived = typeof metadata.waived_count === "number" ? metadata.waived_count : 0;
        return (
          <li key={event.id} className="text-[14px]">
            <div className="flex items-baseline justify-between gap-4">
              <p className="text-ink">{humanizeAction(event.action)}</p>
              <p className="shrink-0 text-[13px] text-muted">
                <LocalTime value={event.created_at} />
              </p>
            </div>
            <p className="text-[13px] text-muted">{event.actor_name ?? "DocuNexa"}</p>
            {reason ? <p className="mt-0.5 text-ink-soft">“{reason}”</p> : null}
            {waived > 0 ? (
              <p className="text-warning">
                Accepted with {waived} error{waived === 1 ? "" : "s"}
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function FileDetails({ detail }: { detail: DocumentDetail }) {
  const { document, activity, extraction_runs: runs } = detail;
  const uploader = activity.find((event) => event.action === "document.uploaded")?.actor_name;
  const readBy = [document.provider, document.provider_model].filter(Boolean).join(", ");
  const rows: [string, React.ReactNode][] = [
    ["File", document.filename],
    ["Size", formatFileSize(document.file_size_bytes)],
    ["Added", <LocalTime key="added" value={document.created_at} exact />],
    ...(uploader ? [["Added by", uploader] as [string, React.ReactNode]] : []),
    ...(document.processed_at
      ? [["Read", <LocalTime key="read" value={document.processed_at} exact />] as [string, React.ReactNode]]
      : []),
    ...(readBy ? [["Read by", readBy] as [string, React.ReactNode]] : []),
    [
      "Fingerprint",
      <span key="sha" className="numeric" title={document.sha256}>
        {shortId(document.sha256, 16)}
      </span>,
    ],
  ];
  const failed = runs.filter((run) => run.safe_error_message);
  return (
    <>
      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-[14px]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="break-words text-ink-soft">{value}</dd>
          </div>
        ))}
      </dl>
      {failed.map((run) => (
        <p key={run.id} className="mt-3 text-[14px] text-muted">
          Attempt {run.attempt_number} failed: {run.safe_error_message}
        </p>
      ))}
    </>
  );
}
