import {
  AlertTriangle,
  ChevronRight,
  FileText,
  History,
  MoreHorizontal,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function ProductPreview({ className }: { className?: string }) {
  return (
    <div className={className}>
      <div className="relative overflow-hidden rounded-lg border border-line bg-surface shadow-lift">
        <div className="flex h-11 items-center justify-between border-b border-line bg-paper px-3.5">
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-danger" />
            <span className="size-2.5 rounded-full bg-amber" />
            <span className="size-2.5 rounded-full bg-success" />
          </div>
          <div className="flex min-w-0 items-center gap-1.5 truncate rounded-md border border-line bg-surface px-2.5 py-1 text-[9.5px] text-muted sm:text-[10.5px]">
            <ShieldCheck className="size-2.5 shrink-0 text-pine" />
            <span className="truncate">app.papertrail.local / review</span>
          </div>
          <div className="hidden w-10 shrink-0 sm:block" />
        </div>

        <div className="grid sm:grid-cols-[148px_1fr]">
          <div className="hidden border-r border-line bg-paper-deep px-3 py-4 text-muted sm:block">
            <div className="flex items-center gap-1.5 px-1.5">
              <span className="flex size-5 items-center justify-center rounded border border-line bg-surface text-[9px] font-semibold text-ink">
                HP
              </span>
              <div className="min-w-0">
                <p className="truncate text-[9px] font-medium text-ink">Harbor &amp; Pine</p>
                <p className="text-[8px] text-muted">Demo workspace</p>
              </div>
            </div>
            <div className="mt-5 space-y-0.5">
              {[
                { label: "Overview", active: false },
                { label: "Documents", active: false },
                { label: "Review", active: true, count: "3" },
                { label: "Duplicates", active: false, count: "1" },
                { label: "Exports", active: false },
                { label: "Activity", active: false },
              ].map((item) => (
                <div
                  key={item.label}
                  className={cn(
                    "flex items-center justify-between rounded px-1.5 py-1.5 text-[9.5px]",
                    item.active ? "bg-surface text-ink shadow-sm" : "text-muted",
                  )}
                >
                  <span>{item.label}</span>
                  {item.count ? (
                    <span className="rounded-full bg-paper-deep px-1.5 text-[8px] text-muted">
                      {item.count}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
            <div className="mt-6 border-t border-line/70 pt-3">
              <div className="flex items-center gap-1.5 text-[9px] text-muted">
                <span className="size-1.5 rounded-full bg-success" />
                Worker online
              </div>
              <p className="mt-1.5 text-[8px] leading-relaxed text-muted">
                Deterministic rules extractor
              </p>
            </div>
          </div>

          <div className="min-w-0 bg-paper">
            <div className="flex items-center justify-between border-b border-line bg-surface px-3 py-2.5 sm:px-4">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-[11px] font-medium text-ink sm:text-[10.5px]">Review queue</span>
                <Badge variant="warning" className="shrink-0 px-1.5 py-0 text-[8.5px]">
                  3 waiting
                </Badge>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 text-[9px] text-muted">
                <span className="hidden rounded border border-line bg-surface px-1.5 py-0.5 min-[420px]:inline">Skip</span>
                <span className="rounded bg-paper-deep px-1.5 py-0.5 text-muted">Approve</span>
              </div>
            </div>

            <div className="grid gap-0 lg:grid-cols-[1.02fr_1fr]">
              <div className="border-b border-line p-3 sm:p-3.5 lg:border-b-0 lg:border-r">
                <div className="mx-auto w-full max-w-[320px] rounded-md border border-line bg-surface p-3 shadow-soft sm:max-w-[230px]">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-display text-[12px] font-semibold leading-tight text-ink sm:text-[11px]">
                        Meridian Freight Ltd.
                      </p>
                      <p className="text-[8.5px] uppercase tracking-[0.12em] text-muted sm:text-[7.5px]">
                        Supplier invoice
                      </p>
                    </div>
                    <span className="rounded-[2px] border border-danger/30 bg-danger-soft px-1.5 py-0.5 text-[7px] font-semibold uppercase tracking-wide text-danger">
                      Review
                    </span>
                  </div>
                  <div className="mt-3 space-y-1 border-y border-line py-2 text-[9px] text-muted sm:text-[7.5px]">
                    <div className="flex justify-between">
                      <span>Invoice no.</span>
                      <span className="font-medium text-ink">INV-77120</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Issued</span>
                      <span className="font-medium text-ink">10 Oct 2026</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Due</span>
                      <span className="font-medium text-ink">24 Oct 2026</span>
                    </div>
                  </div>
                  <div className="mt-2 space-y-1.5 text-[9px] sm:text-[7.5px]">
                    <div className="flex justify-between border-b border-dashed border-line pb-1">
                      <span className="text-muted">LTL freight, 3 pallets</span>
                      <span className="font-medium text-ink">1,200.00</span>
                    </div>
                    <div className="flex justify-between text-muted">
                      <span>Subtotal</span>
                      <span>1,200.00</span>
                    </div>
                    <div className="flex justify-between text-muted">
                      <span>Tax</span>
                      <span>96.00</span>
                    </div>
                    <div className="flex justify-between border-t border-line pt-1 text-[10px] font-semibold text-ink sm:text-[9px]">
                      <span>Total due</span>
                      <span>1,350.00</span>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-1 text-[8px] text-muted sm:text-[6.5px]">
                    <FileText className="size-2" /> 1 of 1 page · PDF
                  </div>
                </div>
              </div>

              <div className="p-3 sm:p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted sm:text-[9px]">
                    Extracted fields
                  </span>
                  <MoreHorizontal className="size-3 text-muted" />
                </div>
                <div className="mt-2 space-y-1">
                  {[
                    { label: "Vendor", value: "Meridian Freight Ltd.", confidence: "96%", tone: "ok" },
                    { label: "Invoice no.", value: "INV-77120", confidence: "94%", tone: "ok" },
                    { label: "Issued", value: "2026-10-10", confidence: "91%", tone: "ok" },
                    { label: "Subtotal", value: "1,200.00", confidence: "95%", tone: "ok" },
                    { label: "Tax", value: "96.00", confidence: "93%", tone: "ok" },
                    {
                      label: "Total",
                      value: "1,296.00",
                      confidence: "corrected",
                      tone: "edited",
                    },
                  ].map((field) => (
                    <div
                      key={field.label}
                      className="group flex items-center justify-between gap-2 rounded border border-transparent px-1.5 py-1 hover:border-line hover:bg-surface"
                    >
                      <div className="min-w-0">
                        <p className="text-[8.5px] text-muted sm:text-[7.5px]">{field.label}</p>
                        <p className="truncate text-[10.5px] font-medium text-ink sm:text-[9px]">{field.value}</p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-1.5 py-0.5 text-[7.5px] font-medium sm:text-[6.5px]",
                          field.tone === "edited"
                            ? "bg-warning-soft text-warning"
                            : "bg-success-soft text-success",
                        )}
                      >
                        {field.tone === "edited" ? "human edit" : field.confidence}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-2.5 rounded border border-amber/30 bg-warning-soft px-2 py-1.5">
                  <div className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 size-2.5 shrink-0 text-warning" />
                    <div>
                      <p className="text-[8px] font-medium text-warning sm:text-[7px]">Total was overridden</p>
                      <p className="mt-0.5 text-[7.5px] leading-relaxed text-muted sm:text-[6.5px]">
                        Subtotal + tax = 1,296.00. Reason recorded in the audit log.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-line bg-surface px-3 py-2 sm:px-4">
          <div className="flex items-center gap-2 text-[9px] text-muted sm:text-[8.5px]">
            <History className="size-2.5 shrink-0" />
            12 audit events on this document
          </div>
          <div className="flex shrink-0 items-center gap-1 text-[9px] font-medium text-pine sm:text-[8.5px]">
            Next in queue <ChevronRight className="size-2.5" />
          </div>
        </div>
      </div>

    </div>
  );
}
