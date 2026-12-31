"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { FileTypeIcon } from "@/components/app/status-badges";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/feedback";
import { Label } from "@/components/ui/input";
import { ExtractionRequestInput } from "@/components/app/extraction-request-input";
import type { UploadResponse, UploadResult } from "@/lib/api/types";
import { FILES_DROPPED, takeFiles } from "@/lib/dropped-files";
import { formatFileSize } from "@/lib/utils";

/** A hint for the file picker. The server decides from the file's content. */
const ACCEPTED_EXT = [
  ".pdf", ".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".bmp", ".gif", ".heic", ".heif",
  ".docx", ".doc", ".xlsx", ".xls", ".pptx", ".odt", ".ods", ".odp",
  ".txt", ".rtf", ".csv", ".tsv", ".md", ".json", ".xml", ".html", ".htm", ".log", ".eml",
];

/** What to expect when no AI reads the files. */
const withoutAi = {
  failing: "The AI is not answering right now, so some values may be missing. You can read a file again later.",
  "not-allowed":
    "AI is off in this workspace, so only labels written exactly as in the file are found. An owner or admin can turn it on in Settings.",
  "not-configured": "This site has no AI set up, so only labels written exactly as in the file are found.",
};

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
        setError(`You can upload ${maxFiles} files at a time.`);
        break;
      }
      const extension = `.${file.name.split(".").pop()?.toLowerCase() ?? ""}`;
      let fileError: string | null = null;
      if (!ACCEPTED_EXT.includes(extension)) {
        fileError = "This type cannot be read";
      } else if (file.size === 0) {
        fileError = "This file is empty";
      } else if (file.size > maxMegabytes * 1024 * 1024) {
        fileError = `Larger than ${maxMegabytes} MB`;
      } else if (next.some((entry) => entry.file.name === file.name && entry.file.size === file.size)) {
        fileError = "Already added";
      }
      next.push({
        id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        error: fileError,
      });
    }
    setFiles(next);
  }, [files, maxFiles, maxMegabytes]);

  // Files dropped on any page of the app end up here.
  useEffect(() => {
    function take() {
      const dropped = takeFiles();
      if (dropped.length > 0 && !uploading) addFiles(dropped);
    }
    take();
    window.addEventListener(FILES_DROPPED, take);
    return () => window.removeEventListener(FILES_DROPPED, take);
  }, [addFiles, uploading]);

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
        const only = payload.results.length === 1 ? payload.results[0] : null;
        if (only?.document_id && only.status !== "failed") {
          // One file: straight to it, where its values appear as they are read.
          router.push(`/app/documents/${only.document_id}`);
          router.refresh();
          return;
        }
        setResults(payload.results);
        setFiles([]);
        router.refresh();
      } else {
        const message =
          (payload && "error" in payload ? payload.error?.message : null) ??
          `Upload failed with status ${xhr.status}.`;
        setError(message);
      }
    };

    xhr.onerror = () => {
      setUploading(false);
      xhrRef.current = null;
      setError("The upload was interrupted. Try again.");
    };

    xhr.onabort = () => {
      setUploading(false);
      xhrRef.current = null;
      setProgress(0);
      toast.message("Upload cancelled");
    };

    xhr.send(form);
  }

  const validCount = files.filter((entry) => !entry.error).length;

  if (results) {
    const failed = results.filter((result) => result.status === "failed").length;
    return (
      <div className="space-y-5">
        <p className="text-[16px] text-ink-soft" role="status">
          {results.length - failed} uploaded{failed > 0 ? `, ${failed} not accepted` : ""}
        </p>
        <ul className="divide-y divide-line border-y border-line">
          {results.map((result, index) => (
            <li key={`${result.filename}-${index}`} className="flex items-center gap-3.5 py-3">
              {result.status === "failed" ? (
                <AlertCircle className="size-4.5 shrink-0 text-danger" aria-hidden />
              ) : (
                <Check className="size-4.5 shrink-0 text-muted" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium text-ink">{result.filename}</p>
                {result.error ? <p className="text-[14px] text-danger">{result.error}</p> : null}
              </div>
              {result.document_id ? (
                <Button asChild size="sm" variant="ghost">
                  <Link href={`/app/documents/${result.document_id}`}>Open</Link>
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Button asChild>
            <Link href="/app/documents">See all documents</Link>
          </Button>
          <Button variant="ghost" onClick={() => setResults(null)}>
            Upload more
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        {/* Dropping works on the whole window, so this is only a button. */}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className={`focus-ring flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-line-strong px-6 text-center transition-colors hover:border-ink/50 hover:bg-ink/[0.03] disabled:opacity-50 ${files.length > 0 ? "h-24" : "h-64"}`}
        >
          {files.length > 0 ? (
            <span className="flex items-center gap-2 text-[15px] font-medium text-ink">
              <Plus className="size-4" aria-hidden /> Add more
            </span>
          ) : (
            <>
              <Plus className="size-8 text-ink" strokeWidth={1.5} aria-hidden />
              <span className="mt-3 font-display text-[1.5rem] text-ink">Choose files or drop them here</span>
              <span className="mt-1.5 text-[14px] text-muted">
                PDF, photo, Office or text, up to {maxMegabytes} MB each
              </span>
            </>
          )}
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPTED_EXT.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose files to upload"
          onChange={(event) => {
            if (event.target.files?.length) addFiles(event.target.files);
            event.target.value = "";
          }}
        />
        {files.length > 0 ? (
          <ul className="mt-3 divide-y divide-line">
            {files.map((entry) => (
              <li key={entry.id} className="flex items-center gap-3.5 py-3">
                <FileTypeIcon filename={entry.file.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium text-ink">{entry.file.name}</p>
                  <p className={`text-[13.5px] ${entry.error ? "text-danger" : "text-muted"}`}>
                    {entry.error ?? formatFileSize(entry.file.size)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => removeFile(entry.id)}
                  disabled={uploading}
                  aria-label={`Remove ${entry.file.name}`}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div>
        <Label htmlFor="extraction-request" className="text-[16px] text-ink">
          What data do you need?
        </Label>
        <p className="mb-3 text-[14.5px] text-muted">Leave this empty for the usual invoice and receipt fields.</p>
        <ExtractionRequestInput
          id="extraction-request"
          value={instructions}
          onChange={setInstructions}
          disabled={uploading}
        />
        {ai && ai !== "on" ? <p className="mt-3 text-[14px] text-warning">{withoutAi[ai]}</p> : null}
      </div>

      {error ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-4 py-3 text-[15px] text-danger">
          {error}
        </p>
      ) : null}

      {uploading ? (
        <div className="flex items-center gap-4">
          <div className="flex-1">
            <Progress value={progress} />
          </div>
          <span className="numeric text-[14px] text-muted">{progress}%</span>
          <Button variant="secondary" onClick={() => xhrRef.current?.abort()}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button size="lg" className="w-full sm:w-auto" onClick={upload} disabled={validCount === 0}>
          {validCount > 1 ? `Upload ${validCount} files` : "Upload"}
        </Button>
      )}
    </div>
  );
}
