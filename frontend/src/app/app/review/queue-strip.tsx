"use client";

import { useEffect, useRef } from "react";
import Link, { useLinkStatus } from "next/link";
import { documentName } from "@/components/app/document-table";
import { issueText } from "@/components/app/status-badges";
import type { DocumentListItem } from "@/lib/api/types";
import { cn, formatMoney } from "@/lib/utils";

/** The waiting documents, always in view. The open one is the sheet of paper. */
export function QueueStrip({ documents, openId }: { documents: DocumentListItem[]; openId: string }) {
  const strip = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const list = strip.current;
    const open = list?.querySelector<HTMLElement>('[aria-current="true"]')?.parentElement;
    if (!list || !open) return;
    // Only sideways: scrollIntoView would also move the page.
    list.scrollLeft = open.offsetLeft - (list.clientWidth - open.clientWidth) / 2;
  }, [openId]);

  return (
    <nav aria-label="Waiting documents">
      <ul ref={strip} className="no-scrollbar relative -mx-4 -my-2 flex gap-2.5 overflow-x-auto px-4 py-2 sm:-mx-6 sm:px-6 xl:mx-0 xl:px-0">
        {documents.map((document) => {
          const open = document.id === openId;
          return (
            <li key={document.id} className={cn("w-60 shrink-0", document.id === openId && "open-sheet-lift")}>
              <Link
                href={`/app/review?doc=${document.id}`}
                scroll={false}
                aria-current={open ? "true" : undefined}
                className={cn(
                  "focus-ring relative block rounded-lg px-4 py-2.5 transition-colors",
                  open ? "sheet open-sheet" : "bg-field text-ink hover:bg-ink/[0.12]",
                )}
              >
                <Entry document={document} open={open} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Entry({ document, open }: { document: DocumentListItem; open: boolean }) {
  const { pending } = useLinkStatus();
  return (
    <span className={cn("block transition-opacity", pending && "opacity-50")}>
      <span className="block truncate pr-4 text-[15px] font-medium">{documentName(document)}</span>
      <span className="mt-0.5 flex items-baseline justify-between gap-3 text-[13px]">
        <span className={cn("truncate", open ? "text-well-muted" : "text-muted")}>
          {issueText(document) ?? document.document_type_label}
        </span>
        <span className="numeric shrink-0">
          {document.total_amount ? formatMoney(document.total_amount, document.currency) : null}
        </span>
      </span>
    </span>
  );
}
