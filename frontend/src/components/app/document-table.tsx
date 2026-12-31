import Link from "next/link";
import { LocalTime } from "@/components/local-time";
import { DocumentStatus, FileTypeIcon, issueText } from "@/components/app/status-badges";
import type { DocumentListItem } from "@/lib/api/types";
import { formatMoney } from "@/lib/utils";

/** What to call a document: people look for the company, then the number. */
export function documentName(document: Pick<DocumentListItem, "vendor_name" | "filename">) {
  return document.vendor_name ?? document.filename;
}

/** Every list of documents in the app. Pressing anywhere on a row opens it. */
export function DocumentTable({ documents, caption }: { documents: DocumentListItem[]; caption: string }) {
  return (
    <table className="w-full table-fixed border-collapse text-left">
      <caption className="sr-only">{caption}</caption>
      <thead className="sr-only sm:not-sr-only">
        <tr className="text-[13px] text-muted">
          <th className="pb-2.5 font-normal">Document</th>
          <th className="hidden w-38 pb-2.5 font-normal xl:table-cell">Type</th>
          <th className="hidden w-52 pb-2.5 font-normal sm:table-cell">Status</th>
          <th className="hidden w-32 pb-2.5 font-normal md:table-cell">Added</th>
          <th className="w-36 pb-2.5 text-right font-normal">Total</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line border-y border-line">
        {documents.map((document) => {
          const issues = document.review_status === "approved" ? null : issueText(document);
          const details = [document.document_number, document.vendor_name ? document.filename : null]
            .filter(Boolean)
            .join(", ");
          return (
            <tr key={document.id} className="row-link transition-colors hover:bg-ink/[0.035]">
              <td className="py-3.5 pr-4">
                <div className="flex items-center gap-3.5">
                  <FileTypeIcon filename={document.filename} />
                  <div className="min-w-0">
                    <Link
                      href={`/app/documents/${document.id}`}
                      className="row-target block truncate text-[15px] font-medium text-ink"
                    >
                      {documentName(document)}
                    </Link>
                    <p className="hidden truncate text-[13px] text-muted sm:block">
                      {details || document.document_type_label}
                    </p>
                    <p className="truncate text-[13px] sm:hidden">
                      <DocumentStatus document={document} />
                    </p>
                  </div>
                </div>
              </td>
              <td className="hidden truncate py-3.5 pr-4 text-[14px] text-muted xl:table-cell">
                {document.document_type_label}
              </td>
              <td className="hidden py-3.5 pr-4 text-[14px] sm:table-cell">
                <DocumentStatus document={document} />
                {issues ? <p className="text-[13px] text-muted">{issues}</p> : null}
              </td>
              <td className="hidden py-3.5 pr-4 text-[14px] text-muted md:table-cell">
                <LocalTime value={document.created_at} />
              </td>
              <td className="numeric w-26 py-3.5 text-right sm:w-36 text-[15px] text-ink">
                {formatMoney(document.total_amount, document.currency)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
