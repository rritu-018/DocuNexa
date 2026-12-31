"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api/client";
import type { DuplicateCandidate, DuplicateSide } from "@/lib/api/types";
import { documentName } from "@/components/app/document-table";
import { SectionTitle } from "@/components/app/page-header";
import { DocumentStatus, FileTypeIcon } from "@/components/app/status-badges";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/primitives";
import { cn, formatDate, formatMoney } from "@/lib/utils";

type Resolution = "confirmed" | "not_duplicate" | "deferred";

const answers: Record<Resolution, string> = {
  confirmed: "Same document",
  not_duplicate: "Different documents",
  deferred: "Decide later",
};

export function DuplicatesDesk({ candidates }: { candidates: DuplicateCandidate[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  const open = candidates.filter((item) => item.status === "pending" || item.status === "deferred");
  // What was put off comes after what nobody has looked at.
  open.sort((a, b) => Number(a.status === "deferred") - Number(b.status === "deferred"));
  const decided = candidates.filter((item) => item.status === "confirmed" || item.status === "not_duplicate");

  async function resolve(candidate: DuplicateCandidate, resolution: Resolution) {
    setBusy(candidate.id);
    try {
      await api.post(`/api/v1/duplicates/${candidate.id}/resolve`, { resolution });
      toast.success(`Saved: ${answers[resolution].toLowerCase()}`);
      router.refresh();
    } catch (caught) {
      toast.error("Could not save that", { description: errorMessage(caught) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-12">
      {open.length === 0 ? (
        <EmptyState title="No duplicates to check" description="New files are compared with the ones you have." />
      ) : (
        <ul className="space-y-10">
          {open.map((candidate) => (
            <li key={candidate.id}>
              <Comparison candidate={candidate} />
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button onClick={() => resolve(candidate, "confirmed")} disabled={busy === candidate.id}>
                  {answers.confirmed}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => resolve(candidate, "not_duplicate")}
                  disabled={busy === candidate.id}
                >
                  {answers.not_duplicate}
                </Button>
                {candidate.status === "pending" ? (
                  <Button variant="ghost" onClick={() => resolve(candidate, "deferred")} disabled={busy === candidate.id}>
                    {answers.deferred}
                  </Button>
                ) : null}
                <p className="ml-auto text-[14px] text-muted">Neither file is deleted.</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {decided.length > 0 ? (
        <section className="space-y-3">
          <SectionTitle>Decided</SectionTitle>
          <ul className="divide-y divide-line border-y border-line">
            {decided.map((candidate) => (
              <li key={candidate.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 text-[15px]">
                <span className="min-w-0 truncate text-ink">
                  <SideLink side={candidate.document} /> and <SideLink side={candidate.candidate} />
                </span>
                <span className="flex items-center gap-3 text-[14px] text-muted">
                  {candidate.status === "confirmed" ? answers.confirmed : answers.not_duplicate}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy === candidate.id}
                    onClick={() => resolve(candidate, "deferred")}
                  >
                    Change
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function SideLink({ side }: { side: DuplicateSide }) {
  return (
    <Link href={`/app/documents/${side.id}`} className="focus-ring rounded underline-offset-4 hover:underline">
      {side.filename}
    </Link>
  );
}

/** Both files in columns. Only what differs is marked, so nothing has to be compared by eye. */
function Comparison({ candidate }: { candidate: DuplicateCandidate }) {
  const { document: a, candidate: b } = candidate;
  const rows: [string, (side: DuplicateSide) => string][] = [
    ["Company", (side) => side.vendor_name ?? "—"],
    ["Number", (side) => side.document_number ?? "—"],
    ["Date", (side) => formatDate(side.document_date)],
    ["Total", (side) => formatMoney(side.total_amount, side.currency)],
  ];
  return (
    <table className="w-full table-fixed text-left text-[15px]">
      <caption className="pb-4 text-left font-display text-[1.375rem] text-ink">
        {documentName(a)}
        {candidate.match_reasons.length > 0 ? (
          <span className="mt-0.5 block font-sans text-[14px] tracking-normal text-muted">
            {candidate.match_reasons.join(", ")}
          </span>
        ) : null}
      </caption>
      <thead>
        <tr className="border-b border-line align-bottom">
          <th className="w-20 sm:w-36">
            <span className="sr-only">Value</span>
          </th>
          {[a, b].map((side) => (
            <th key={side.id} className="pb-3 pr-4 font-normal">
              <Link
                href={`/app/documents/${side.id}`}
                className="focus-ring flex items-center gap-3 rounded-lg text-ink underline-offset-4 hover:underline"
              >
                <FileTypeIcon filename={side.filename} className="hidden sm:flex" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{side.filename}</span>
                  <DocumentStatus document={side as Parameters<typeof DocumentStatus>[0]["document"]} className="text-[13px]" />
                </span>
              </Link>
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line border-b border-line">
        {rows.map(([label, read]) => {
          const same = read(a) === read(b);
          return (
            <tr key={label}>
              <th className="py-3 text-[14px] font-normal text-muted">{label}</th>
              {[a, b].map((side) => (
                <td key={side.id} className="numeric break-words py-3 pr-4 text-ink">
                  <span className={cn(!same && "mark-check")}>{read(side)}</span>
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
