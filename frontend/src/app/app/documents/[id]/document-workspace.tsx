"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  FileText,
  MoreHorizontal,
  RefreshCw,
  RotateCcw,
  Trash2,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api/client";
import type { DocumentDetail, FieldRecord } from "@/lib/api/types";
import { isEditableField, isRequestedField, sortFields } from "@/lib/document-fields";
import { outputFormats } from "@/lib/output-formats";
import { cn, formatMoney } from "@/lib/utils";
import { LocalTime } from "@/components/local-time";
import { documentName } from "@/components/app/document-table";
import { TabRow, ViewTab } from "@/components/app/section-tabs";
import { useSession } from "@/components/app/session-provider";
import { DocumentStatus } from "@/components/app/status-badges";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { ExtractionRequestDialog, OverrideDialog, RejectDialog } from "./document-dialogs";
import { DocumentMore } from "./document-more";
import { FieldRow, findingText, isError } from "./field-row";

/** Where the reviewer goes from here, when the document is open on the Review page. */
export interface ReviewPlace {
  /** This document on the Review page. */
  here: string;
  /** The next waiting one, if there is any. */
  next: string | null;
}

export function DocumentWorkspace({ detail, review }: { detail: DocumentDetail; review?: ReviewPlace }) {
  const router = useRouter();
  const pathname = usePathname();
  const session = useSession();
  // Side by side on a wide screen; one at a time on a narrow one.
  const [pane, setPane] = useState<"data" | "file">("data");
  const [editing, setEditing] = useState<string | null>(null);
  const [showEmpty, setShowEmpty] = useState(false);
  const [dialog, setDialog] = useState<"override" | "reject" | "request" | "delete" | null>(null);
  const [action, setAction] = useState<string | null>(null);

  const document = detail.document;
  const membership =
    session.memberships.find((item) => item.workspace_id === session.active_workspace_id) ??
    session.memberships[0];
  const canManage = ["owner", "admin", "member"].includes(membership?.role ?? "");
  const canDelete = ["owner", "admin"].includes(membership?.role ?? "");

  const isApproved = document.review_status === "approved";
  const isRejected = document.review_status === "rejected";
  const isProcessing = ["queued", "uploaded", "extracting", "validating"].includes(document.processing_status);
  const isFailed = document.processing_status === "failed";
  // Also when fields can be corrected: not while a run is active or has failed.
  const canDecide = ["completed", "review_required"].includes(document.processing_status);
  const canRequest = canManage && !isProcessing && !isApproved;
  // Read by the built-in rules, which only match labels: an empty answer to a
  // request then means nobody looked, not that the document lacks the value.
  const readByRules = canDecide && document.provider === "deterministic-rules-v1";
  const unchecked = readByRules && document.extraction_instructions !== null;
  // Trying again only helps when the AI was asked and did not answer.
  const aiNotAllowed = document.processing_warnings.some((warning) => warning.includes("does not allow outside AI"));
  const blockers = isApproved ? 0 : detail.approval_blockers.length;
  const pendingDuplicate = detail.duplicates.find((duplicate) => duplicate.status === "pending");
  const next = review ? review.next : detail.next_review_id ? `/app/documents/${detail.next_review_id}` : null;
  // Every refresh signs a new link. Keeping the first one stops the preview from
  // reloading, and losing its page, each time something is saved.
  const [previewUrl] = useState(detail.file_url);

  const { requested, filled, empty } = useMemo(() => {
    const standard = sortFields(
      detail.fields.filter((field) => field.field_key !== "line_items" && !isRequestedField(field.field_key)),
    );
    const flagged = new Set(
      detail.validations.filter((item) => item.status === "failed").map((item) => item.field_key),
    );
    const shown = (field: FieldRecord) => Boolean(field.current_value) || flagged.has(field.field_key);
    return {
      requested: detail.fields.filter((field) => isRequestedField(field.field_key)),
      filled: standard.filter(shown),
      empty: standard.filter((field) => !shown(field)),
    };
  }, [detail.fields, detail.validations]);

  // A reviewer starts with what is wrong, then what is uncertain, then the rest.
  const concern = (field: FieldRecord) => {
    const found = detail.validations.filter(
      (item) => item.status === "failed" && item.field_key === field.field_key,
    );
    return found.some(isError) ? 2 : found.length > 0 ? 1 : 0;
  };
  const toCheck = review && !isApproved
    ? [...requested, ...filled].filter((field) => concern(field) > 0).sort((a, b) => concern(b) - concern(a))
    : [];
  const remaining = (fields: FieldRecord[]) => fields.filter((field) => !toCheck.includes(field));

  // Everything found is written under the field it is about. The rest goes on top.
  const listed = new Set([...requested, ...filled, ...empty].map((field) => field.field_key));
  const general = detail.validations.filter(
    (item) => item.status === "failed" && !(item.field_key && listed.has(item.field_key)),
  );

  useEffect(() => {
    if (!isProcessing) return;
    const timer = window.setInterval(() => router.refresh(), 5000);
    return () => window.clearInterval(timer);
  }, [isProcessing, router]);

  async function run(key: string, task: () => Promise<unknown>, message: string) {
    setAction(key);
    try {
      await task();
      toast.success(message);
      router.refresh();
    } catch (caught) {
      toast.error("That did not work", { description: errorMessage(caught) });
    } finally {
      setAction(null);
    }
  }

  const retry = () => run("retry", () => api.post(`/api/v1/documents/${document.id}/retry`), "Reading it again");

  /** After a decision the next waiting document opens by itself. */
  function decided(word: "approved" | "rejected") {
    setDialog(null);
    const waited =
      ["not_reviewed", "in_review"].includes(document.review_status) && document.processing_status === "review_required";
    // On the Review page the last decision leads to the empty queue.
    const goesOn = waited ? (next ?? (review ? "/app/review" : null)) : null;
    toast.success(`${documentName(document)} ${word}`, {
      action: goesOn ? { label: "Go back", onClick: () => router.push(review?.here ?? pathname) } : undefined,
    });
    if (goesOn) router.push(goesOn);
    router.refresh();
  }

  async function approve() {
    if (blockers > 0) {
      setDialog("override");
      return;
    }
    setAction("approve");
    try {
      await api.post(`/api/v1/documents/${document.id}/approve`, {});
      decided("approved");
    } catch (caught) {
      toast.error("Could not approve this document", { description: errorMessage(caught) });
    } finally {
      setAction(null);
    }
  }

  /** Links expire after five minutes, so opening the file asks for a fresh one. */
  async function openOriginal(event: React.MouseEvent) {
    event.preventDefault();
    // Opened before waiting, or the browser would block it as a pop-up.
    const tab = window.open("", "_blank");
    try {
      const { url } = await api.get<{ url: string }>(`/api/v1/documents/${document.id}/file-url`);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        window.location.href = url;
      }
    } catch (caught) {
      tab?.close();
      toast.error("Could not open the file", { description: errorMessage(caught) });
    }
  }

  async function deleteDocument() {
    setAction("delete");
    try {
      await api.delete(`/api/v1/documents/${document.id}`);
      toast.success("Document deleted");
      router.push("/app/documents");
      router.refresh();
    } catch (caught) {
      toast.error("Could not delete the document", { description: errorMessage(caught) });
      setAction(null);
    }
  }

  function row(field: FieldRecord) {
    const asked = isRequestedField(field.field_key);
    return (
      <FieldRow
        key={field.id}
        documentId={document.id}
        field={field}
        findings={detail.validations.filter(
          (item) => item.field_key === field.field_key && item.status !== "passed",
        )}
        editable={canDecide && isEditableField(field.field_key)}
        editing={editing === field.id}
        onEdit={() => setEditing(field.id)}
        onClose={() => setEditing(null)}
        onSaved={() => router.refresh()}
        currency={document.currency}
        unchecked={asked && unchecked}
      />
    );
  }

  // Browsers cannot render TIFF, iPhone photos or Office files.
  const isImage =
    document.mime_type.startsWith("image/") && !["image/tiff", "image/heic"].includes(document.mime_type);
  const canPreview = isImage || ["application/pdf", "text/plain"].includes(document.mime_type);
  const mainFormat = document.output_format ?? "xlsx";
  const formats = [...outputFormats].sort((a, b) => Number(b.value === mainFormat) - Number(a.value === mainFormat));

  return (
    <div
      className={cn(
        "xl:grid xl:grid-cols-[minmax(0,1.15fr)_minmax(440px,1fr)] xl:gap-10",
        review ? "xl:min-h-0 xl:flex-1" : "xl:h-[calc(100svh-4rem)]",
      )}
    >
      <div className="mb-5 xl:hidden">
        <TabRow label="Show">
          <ViewTab active={pane === "data"} onClick={() => setPane("data")}>
            Data
          </ViewTab>
          <ViewTab active={pane === "file"} onClick={() => setPane("file")}>
            File
          </ViewTab>
        </TabRow>
      </div>

      <section
        aria-label="File"
        className={cn(
          "relative h-[calc(100svh-17rem)] min-h-[360px] overflow-hidden rounded-xl bg-sidebar xl:mb-5 xl:block xl:h-auto",
          pane !== "file" && "hidden",
        )}
      >
        {isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt={document.filename} className="h-full w-full object-contain p-4" />
        ) : canPreview ? (
          <iframe
            src={document.mime_type === "application/pdf" ? `${previewUrl}#toolbar=0&navpanes=0&view=FitH` : previewUrl}
            title={document.filename}
            className="h-full w-full border-0 bg-light"
          />
        ) : (
          <EmptyState icon={<FileText />} title="No preview for this file" className="h-full" />
        )}
        <Button asChild size="icon" variant="secondary" className="absolute right-3 top-3 shadow-lift!">
          <a
            href={detail.file_url}
            onClick={openOriginal}
            target="_blank"
            rel="noreferrer"
            aria-label="Open the file in a new tab"
            title="Open in a new tab"
          >
            <ExternalLink />
          </a>
        </Button>
      </section>

      <section
        aria-label="Data"
        className={cn("min-h-0 min-w-0 flex-col xl:flex", pane === "data" ? "flex" : "hidden")}
      >
        <div className="scrollbar-thin min-h-0 flex-1 xl:-mr-4 xl:overflow-y-auto xl:pl-3 xl:pr-7">
          <header>
            <div className="flex items-center justify-between gap-3">
              {review ? (
                <DocumentStatus document={document} className="text-[15px]" />
              ) : (
                <Link
                  href="/app/documents"
                  className="focus-ring inline-flex items-center gap-1.5 rounded text-[14px] text-muted transition-colors hover:text-ink"
                >
                  <ArrowLeft className="size-3.5" aria-hidden /> Documents
                </Link>
              )}
              <div className="flex items-center gap-1">
                {canDecide ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm">
                        <Download /> Download <ChevronDown />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      {formats.map((format) => (
                        <DropdownMenuItem key={format.value} asChild>
                          <a href={`/api/v1/documents/${document.id}/result?format=${format.value}`}>{format.label}</a>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label="More actions">
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuItem onSelect={() => setDialog("request")} disabled={!canRequest}>
                      <Wand2 /> Ask for other data
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() =>
                        run("validate", () => api.post(`/api/v1/documents/${document.id}/validate`), "Checked again")
                      }
                      disabled={!canDecide || isApproved || action === "validate"}
                    >
                      <RefreshCw /> Check again
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => setDialog("delete")}
                      className="text-danger"
                      disabled={!canDelete}
                    >
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
            <div className="mt-3 flex items-start justify-between gap-6">
              <h1 className="min-w-0 break-words font-display text-[1.875rem] leading-[1.15] text-ink">
                {documentName(document)}
              </h1>
              {document.total_amount ? (
                <p className="numeric shrink-0 font-display text-[1.875rem] leading-[1.15] text-ink">
                  {formatMoney(document.total_amount, document.currency)}
                </p>
              ) : null}
            </div>
            <p className="mt-1.5 flex flex-wrap gap-x-4 text-[15px]">
              {review ? null : <DocumentStatus document={document} />}
              <span className="text-muted">
                {[document.document_type_label, document.document_number].filter(Boolean).join(" ")}
              </span>
            </p>
          </header>

          <div className="mt-5 space-y-2 empty:hidden">
            {isProcessing ? (
              <Notice>
                <Spinner className="mr-2 size-3.5" /> Reading the file. The values appear here by themselves.
              </Notice>
            ) : null}
            {isFailed ? (
              <Notice
                tone="danger"
                action={
                  <Button size="sm" loading={action === "retry"} onClick={retry}>
                    {action === "retry" ? null : <RotateCcw />} Try again
                  </Button>
                }
              >
                {document.processing_error ?? "The file could not be read."}
              </Notice>
            ) : null}
            {document.processing_warnings.map((warning) => (
              <Notice
                key={warning}
                tone="warning"
                action={
                  unchecked && !aiNotAllowed && canRequest ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={action === "ask-again"}
                      onClick={() =>
                        run(
                          "ask-again",
                          () =>
                            api.post(`/api/v1/documents/${document.id}/extract`, {
                              instructions: document.extraction_instructions,
                            }),
                          "Reading it again",
                        )
                      }
                    >
                      Try again
                    </Button>
                  ) : null
                }
              >
                {warning}
              </Notice>
            ))}
            {isRejected && document.rejection_reason ? (
              <Notice tone="danger">Rejected: “{document.rejection_reason}”</Notice>
            ) : null}
            {pendingDuplicate ? (
              <Notice tone="warning" action={<NoticeLink href="/app/duplicates">Compare</NoticeLink>}>
                Looks like {pendingDuplicate.other_filename}
              </Notice>
            ) : null}
            {general.map((item) => (
              <Notice key={item.id} tone={isError(item) ? "danger" : "warning"}>
                {findingText(item, document.currency)}
              </Notice>
            ))}
          </div>

          {document.extraction_instructions ? (
            <div className="mt-6 flex items-start justify-between gap-4 text-[14px]">
              <p className="whitespace-pre-wrap break-words text-muted">
                You asked for: <span className="text-ink-soft">{document.extraction_instructions}</span>
              </p>
              {canRequest ? (
                <button
                  type="button"
                  onClick={() => setDialog("request")}
                  className="focus-ring shrink-0 rounded font-medium text-ink-soft underline underline-offset-4 hover:text-ink"
                >
                  Change
                </button>
              ) : null}
            </div>
          ) : null}

          {toCheck.length > 0 ? (
            <section className="mt-5 border-b border-line pb-3">
              <h2 className="mb-1 font-display text-[1.125rem] text-ink">Check these first</h2>
              <ul>{toCheck.map(row)}</ul>
            </section>
          ) : null}
          {remaining(requested).length > 0 ? (
            <ul className="mt-3 border-b border-line pb-3">{remaining(requested).map(row)}</ul>
          ) : null}
          <ul className="mt-4">
            {remaining(filled).map(row)}
            {showEmpty ? empty.map(row) : null}
          </ul>
          {empty.length > 0 && !showEmpty ? (
            <button
              type="button"
              onClick={() => setShowEmpty(true)}
              className="focus-ring mt-1 rounded py-1.5 text-[14px] text-muted underline-offset-4 hover:text-ink hover:underline"
            >
              Show {empty.length} empty field{empty.length === 1 ? "" : "s"}
            </button>
          ) : null}
          {readByRules && !document.extraction_instructions && document.processing_warnings.length === 0 ? (
            <p className="mt-2 text-[14px] text-muted">Read without AI, so some values may be missing.</p>
          ) : null}

          <div className="mt-6 pb-6">
            <DocumentMore detail={detail} />
          </div>
        </div>

        {canDecide || next ? (
          <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 -mx-4 flex min-h-18 items-center gap-2 border-t border-line bg-paper px-4 py-3 sm:-mx-6 sm:px-6 lg:bottom-0 xl:static xl:mx-0 xl:px-3">
            {isApproved ? (
              <p className="flex items-center gap-2 text-[15px] text-ink-soft">
                <Check className="size-4" aria-hidden /> Approved{" "}
                {document.approved_at ? <LocalTime value={document.approved_at} /> : null}
              </p>
            ) : canDecide ? (
              <Button
                variant="secondary"
                size="lg"
                className="px-4 sm:px-6"
                onClick={() => setDialog("reject")}
                disabled={!detail.can_approve}
                title={detail.can_approve ? undefined : "Your role cannot reject documents"}
              >
                Reject
              </Button>
            ) : null}
            <div className="ml-auto flex items-center gap-2">
              {next ? (
                <Button asChild size="lg" className="px-3 sm:px-6" variant={isApproved || !canDecide ? "primary" : "ghost"}>
                  <Link href={next} scroll={false}>
                    {isApproved || !canDecide ? "Next" : "Skip"} {isApproved || !canDecide ? <ArrowRight /> : null}
                  </Link>
                </Button>
              ) : null}
              {canDecide && !isApproved ? (
                <Button
                  size="lg"
                  className="px-4 sm:px-6"
                  variant={blockers > 0 ? "secondary" : "primary"}
                  onClick={approve}
                  loading={action === "approve"}
                  disabled={!detail.can_approve}
                  title={detail.can_approve ? undefined : "Your role cannot approve documents"}
                >
                  {blockers > 0 ? "Approve anyway" : "Approve"}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>

      {dialog === "request" ? (
        <ExtractionRequestDialog
          documentId={document.id}
          current={document.extraction_instructions}
          onClose={() => setDialog(null)}
          onRequested={() => router.refresh()}
        />
      ) : null}
      {dialog === "override" ? (
        <OverrideDialog detail={detail} onClose={() => setDialog(null)} onApproved={() => decided("approved")} />
      ) : null}
      {dialog === "reject" ? (
        <RejectDialog documentId={document.id} onClose={() => setDialog(null)} onRejected={() => decided("rejected")} />
      ) : null}
      <Dialog open={dialog === "delete"} onOpenChange={(open) => setDialog(open ? "delete" : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this document?</DialogTitle>
            <DialogDescription>
              The file and its data are removed for good. Its history stays in the activity log.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={action === "delete"} onClick={deleteDocument}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Notice({
  tone = "neutral",
  action,
  children,
}: {
  tone?: "neutral" | "warning" | "danger";
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const tones = {
    neutral: "bg-field text-ink-soft",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-danger",
  };
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex min-h-12 items-center justify-between gap-4 rounded-lg px-4 py-2.5 text-[15px]", tones[tone])}
    >
      <p className="min-w-0 break-words">{children}</p>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

function NoticeLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="focus-ring rounded font-semibold underline underline-offset-4">
      {children}
    </Link>
  );
}
