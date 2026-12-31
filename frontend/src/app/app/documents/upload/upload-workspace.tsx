"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Files,
  Info,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/feedback";
import { Label } from "@/components/ui/input";
import { Alert } from "@/components/ui/primitives";
import { ExtractionRequestInput } from "@/components/app/extraction-request-input";
import type { UploadResponse, UploadResult } from "@/lib/api/types";
import { formatFileSize, cn } from "@/lib/utils";

/** A hint for the file picker. The server decides from the file's content. */
const ACCEPTED_EXT = [
  ".pdf", ".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".bmp", ".gif", ".heic", ".heif",
  ".docx", ".doc", ".xlsx", ".xls", ".pptx", ".odt", ".ods", ".odp",
  ".txt", ".rtf", ".csv", ".tsv", ".md", ".json", ".xml", ".html", ".htm", ".log", ".eml",
];

interface PendingFile {
  id: string;
  file: File;
  error: string | null;
}

export function UploadWorkspace({
  ai,
  maxFiles,
  maxMegabytes,
}: {
  ai: "on" | "failing" | "not-allowed" | "not-configured" | null;
  maxFiles: number;
  maxMegabytes: number;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [instructions, setInstructions] = useState("");
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [results, setResults] = useState<UploadResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const addFiles = useCallback((incoming: FileList | File[]) => {
    setError(null);
    setResults(null);
    const next = [...files];
    for (const file of Array.from(incoming)) {
      if (next.filter((entry) => !entry.error).length >= maxFiles) {
        setError(`A batch can contain at most ${maxFiles} files.`);
        break;
      }
      const extension = `.${file.name.split(".").pop()?.toLowerCase() ?? ""}`;
      let fileError: string | null = null;
      if (!ACCEPTED_EXT.includes(extension)) {
        fileError = "Unsupported type. Use a PDF, image, Office or text file.";
      } else if (file.size === 0) {
        fileError = "This file is empty.";
      } else if (file.size > maxMegabytes * 1024 * 1024) {
        fileError = `Larger than the ${maxMegabytes} MB limit.`;
      } else if (next.some((entry) => entry.file.name === file.name && entry.file.size === file.size)) {
        fileError = "Already added to this batch.";
      }
      next.push({
        id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        error: fileError,
      });
    }
    setFiles(next);
  }, [files, maxFiles, maxMegabytes]);

  function removeFile(id: string) {
    if (uploading) return;
    setFiles((current) => current.filter((entry) => entry.id !== id));
  }

  function upload() {
    const valid = files.filter((entry) => !entry.error);
    if (valid.length === 0) return;
    setUploading(true);
    setProgress(0);
    setError(null);
    setResults(null);

    const form = new FormData();
    if (instructions.trim()) form.append("instructions", instructions.trim());
    for (const entry of valid) form.append("files", entry.file, entry.file.name);

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;
    xhr.open("POST", "/api/v1/documents");
    xhr.withCredentials = true;
    xhr.setRequestHeader("Accept", "application/json");

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        setProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      setUploading(false);
      xhrRef.current = null;
      setProgress(100);
      let payload: UploadResponse | { error?: { message?: string } } | null = null;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        payload = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && payload && "results" in payload) {
        setResults(payload.results);
        const failed = payload.results.filter((result) => result.status === "failed");
        if (failed.length === 0) {
          toast.success("Upload complete", {
            description: `${payload.results.length} document${payload.results.length === 1 ? "" : "s"} queued for processing.`,
          });
        } else {
          toast.warning("Upload finished with issues", {
            description: `${failed.length} file${failed.length === 1 ? "" : "s"} could not be accepted.`,
          });
        }
        setFiles([]);
        router.refresh();
      } else {
        const message =
          (payload && "error" in payload ? payload.error?.message : null) ??
          `Upload failed with status ${xhr.status}.`;
        setError(message);
        toast.error("Upload failed", { description: message });
      }
    };

    xhr.onerror = () => {
      setUploading(false);
      xhrRef.current = null;
      setError("The upload was interrupted. Check that the API is still running and try again.");
    };

    xhr.onabort = () => {
      setUploading(false);
      xhrRef.current = null;
      setProgress(0);
      toast.message("Upload cancelled");
    };

    xhr.send(form);
  }

  function cancel() {
    xhrRef.current?.abort();
  }

  const validCount = files.filter((entry) => !entry.error).length;
  const invalidCount = files.length - validCount;
  const totalBytes = files.reduce((sum, entry) => sum + entry.file.size, 0);

  return (
    <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
      <div className="space-y-4">
        <div className="rounded-xl border border-line bg-surface p-5">
          <Label htmlFor="extraction-request">What data do you need?</Label>
          <p className="mb-3 text-[13.5px] leading-relaxed text-muted">
            Describe it in your own words. It applies to every file in this batch and can be changed
            later. Leave it empty to extract the standard invoice and receipt fields.
          </p>
          <ExtractionRequestInput
            id="extraction-request"
            value={instructions}
            onChange={setInstructions}
            disabled={uploading}
          />
          {ai === "not-allowed" && instructions.trim() ? (
            <Alert
              tone="warning"
              title="This workspace has not allowed AI"
              icon={<AlertCircle />}
              className="mt-3"
            >
              Only labels that appear in the document exactly as you typed them can be found. An
              owner or admin can allow AI under Settings, AI permissions.
            </Alert>
          ) : null}
          {ai === "not-configured" && instructions.trim() ? (
            <Alert
              tone="warning"
              title="No AI provider is configured"
              icon={<AlertCircle />}
              className="mt-3"
            >
              Only labels that appear in the document exactly as you typed them can be found. Set{" "}
              <code>OPENAI_API_KEY</code> and <code>DOCUNEXA_PROVIDER=auto</code> on the server to
              have requests understood.
            </Alert>
          ) : null}
        </div>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (event.dataTransfer.files.length) addFiles(event.dataTransfer.files);
          }}
          className={cn(
            "relative flex min-h-[240px] flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed px-6 py-10 text-center transition-colors",
            dragging
              ? "border-accent bg-success-soft/50"
              : "border-line-strong bg-surface hover:border-ink/25 hover:bg-surface-muted/60",
          )}
        >
          <span
            className={cn(
              "relative flex size-14 items-center justify-center rounded-2xl border shadow-sm",
              dragging ? "scale-105 border-accent/30 bg-surface text-accent" : "border-line bg-paper text-accent",
            )}
          >
            <UploadCloud className="size-6" />
          </span>
          <h2 className="relative mt-5 font-display text-xl font-semibold text-ink">
            {dragging ? "Drop to add documents" : "Drop documents here"}
          </h2>
          <p className="relative mt-2 max-w-sm text-[14px] leading-relaxed text-muted">
            PDF, images, Word, Excel, PowerPoint, OpenDocument or text. Up to {maxFiles} files per
            batch, {maxMegabytes} MB each. The server checks each file&apos;s real type before storing it.
          </p>
          <div className="relative mt-5 flex items-center gap-2">
            <Button type="button" onClick={() => inputRef.current?.click()} disabled={uploading}>
              <Files /> Choose files
            </Button>
            <span className="text-[12.5px] text-muted">or drag and drop</span>
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPTED_EXT.join(",")}
            className="sr-only"
            aria-label="Choose files to upload"
            onChange={(event) => {
              if (event.target.files?.length) addFiles(event.target.files);
              event.target.value = "";
            }}
          />
        </div>

        {error ? (
          <Alert tone="danger" title="Upload problem" icon={<AlertCircle />}>
            {error}
          </Alert>
        ) : null}

        {files.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <p className="text-[13.5px] font-medium text-ink">
                  {files.length} file{files.length === 1 ? "" : "s"} in this batch
                </p>
                <p className="mt-0.5 text-[12.5px] text-muted">
                  {(totalBytes / 1024 / 1024).toFixed(1)} MB total
                  {invalidCount > 0 ? ` · ${invalidCount} need attention` : ""}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setFiles([])}
                disabled={uploading}
              >
                Clear
              </Button>
            </div>
            <ul className="divide-y divide-line/80">
              {files.map((entry) => (
                <li key={entry.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-line bg-paper text-accent">
                    <FileText className="size-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-ink">{entry.file.name}</p>
                    <p className="mt-0.5 text-[12px] text-muted">
                      {formatFileSize(entry.file.size)}
                      {entry.error ? ` · ${entry.error}` : " · ready"}
                    </p>
                  </div>
                  {entry.error ? <AlertCircle className="size-3.5 shrink-0 text-danger" /> : null}
                  <button
                    type="button"
                    onClick={() => removeFile(entry.id)}
                    disabled={uploading}
                    className="rounded p-1.5 text-muted hover:bg-paper-deep hover:text-danger disabled:opacity-40"
                    aria-label={`Remove ${entry.file.name}`}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="space-y-3 border-t border-line px-4 py-3">
              {uploading ? (
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[12.5px] text-muted">
                    <span>Uploading and verifying…</span>
                    <span className="numeric">{progress}%</span>
                  </div>
                  <Progress value={progress} />
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3">
                <p className="text-[12.5px] text-muted">
                  {validCount} file{validCount === 1 ? "" : "s"} will be queued for processing.
                </p>
                <div className="flex gap-2">
                  {uploading ? (
                    <Button type="button" variant="secondary" size="sm" onClick={cancel}>
                      <X /> Cancel
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    onClick={upload}
                    disabled={validCount === 0 || uploading}
                    loading={uploading}
                  >
                    {uploading ? null : <UploadCloud />}
                    {uploading ? "Uploading" : "Upload batch"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {results ? (
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <p className="text-[13.5px] font-medium text-ink">Upload results</p>
                <p className="mt-0.5 text-[12.5px] text-muted">
                  {results.filter((result) => result.status !== "failed").length} accepted ·{" "}
                  {results.filter((result) => result.status === "failed").length} rejected
                </p>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/app/review">
                  Review queue <ArrowRight />
                </Link>
              </Button>
            </div>
            <ul className="divide-y divide-line/80">
              {results.map((result, index) => (
                <li key={`${result.filename}-${index}`} className="flex items-center gap-3 px-4 py-3">
                  {result.status === "failed" ? (
                    <AlertCircle className="size-4 shrink-0 text-danger" />
                  ) : (
                    <CheckCircle2 className="size-4 shrink-0 text-accent" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-ink">{result.filename}</p>
                    <p className="mt-0.5 text-[12px] text-muted">
                      {result.error ?? (result.status === "queued" ? "Queued for processing" : result.status)}
                    </p>
                  </div>
                  {result.document_id ? (
                    <Button asChild size="sm" variant="secondary">
                      <Link href={`/app/documents/${result.document_id}`}>Open</Link>
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <aside className="space-y-4">
        <div className="rounded-xl border border-line bg-surface p-5">
          <h2 className="text-[13.5px] font-semibold text-ink">What happens next</h2>
          <ol className="mt-4 space-y-4">
            {[
              {
                title: "We check the file",
                body: "DocuNexa looks at what the file really is and stores it privately.",
              },
              {
                title: "It gets read",
                body: "OCR turns scans and photos into text, then what you asked for is extracted. This usually takes a few seconds.",
              },
              {
                title: "You get your data",
                body: "Anything missing or uncertain is flagged. Totals and dates on invoices are checked too.",
              },
              {
                title: "You decide",
                body: "Compare the data with the file, fix what's wrong, then approve or reject it.",
              },
            ].map((step, index) => (
              <li key={step.title} className="flex gap-3">
                <span className="w-4 shrink-0 text-[15px] font-semibold text-accent">{index + 1}</span>
                <div>
                  <p className="text-[15px] font-semibold text-ink">{step.title}</p>
                  <p className="mt-0.5 text-[14px] leading-relaxed text-muted">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        {ai === "failing" ? (
          <Alert tone="warning" title="The AI is not answering right now" icon={<AlertCircle />}>
            Files you upload are read by the built-in rules until it does, and values may be missing.
            You can try again later from the document&apos;s page.
          </Alert>
        ) : null}

        {ai === "not-allowed" || ai === "not-configured" ? (
          <div className="rounded-xl border border-warning/30 bg-warning-soft p-4">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 size-3.5 shrink-0 text-warning" />
              <div>
                <p className="text-[13px] font-medium text-warning">Running without AI</p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
                  {ai === "not-allowed"
                    ? "This workspace has not allowed AI."
                    : "This site has no AI service set up."}{" "}
                  Expect gaps: built-in rules read clearly labelled invoices, but often miss the
                  shop, date or total on receipts and scans. For requests they only find labels you
                  type exactly as they appear in the file.
                  {ai === "not-allowed"
                    ? " An owner or admin can allow AI under Settings, AI permissions."
                    : null}
                </p>
              </div>
            </div>
          </div>
        ) : null}

      </aside>
    </div>
  );
}
