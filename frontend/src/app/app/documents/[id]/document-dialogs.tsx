"use client";

import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { api, ApiError, errorMessage } from "@/lib/api/client";
import type { DocumentDetail } from "@/lib/api/types";
import { ExtractionRequestInput } from "@/components/app/extraction-request-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldError, Label, Textarea } from "@/components/ui/input";
import { findingText } from "./field-row";

export function ExtractionRequestDialog({
  documentId,
  current,
  onClose,
  onRequested,
}: {
  documentId: string;
  current: string | null;
  onClose: () => void;
  onRequested: () => void;
}) {
  const [value, setValue] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.post(`/api/v1/documents/${documentId}/extract`, { instructions: value.trim() });
      toast.success("Reading it again");
      onClose();
      onRequested();
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.fieldErrors.instructions
          ? caught.fieldErrors.instructions
          : errorMessage(caught, "Could not start reading."),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>What data do you need?</DialogTitle>
          <DialogDescription>The file is read again. Values you corrected are kept.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label htmlFor="document-request" className="sr-only">
              Request
            </Label>
            <ExtractionRequestInput id="document-request" value={value} onChange={setValue} disabled={saving} />
            {error ? <FieldError>{error}</FieldError> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Read again
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Approving with errors still open: owners and admins only, with a reason. */
export function OverrideDialog({
  detail,
  onClose,
  onApproved,
}: {
  detail: DocumentDetail;
  onClose: () => void;
  onApproved: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const errors = detail.validations.filter((item) => item.status === "failed" && item.severity === "critical");
  const many = errors.length !== 1;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (reason.trim().length < 10) {
      setError("Write at least 10 characters.");
      return;
    }
    setSaving(true);
    try {
      await api.post(`/api/v1/documents/${detail.document.id}/approve`, { override_reason: reason.trim() });
      onApproved();
    } catch (caught) {
      setError(errorMessage(caught, "Could not approve this document."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{many ? `Approve with ${errors.length} errors?` : "Approve with an error?"}</DialogTitle>
          <DialogDescription>
            {detail.can_override
              ? "Your reason is saved in the history."
              : "Only an owner or admin can do this. Correct the value, or ask one of them."}
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-1 rounded-lg bg-danger-soft px-4 py-3 text-[14px] text-danger">
          {errors.map((item) => (
            <li key={item.id}>{findingText(item, detail.document.currency)}</li>
          ))}
        </ul>
        <form onSubmit={submit} className="space-y-4">
          {detail.can_override ? (
            <div>
              <Label htmlFor="override-reason">Why is it right to approve?</Label>
              <Textarea
                id="override-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                rows={3}
                maxLength={500}
                autoFocus
                aria-invalid={Boolean(error)}
              />
              {error ? <FieldError>{error}</FieldError> : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {detail.can_override ? "Cancel" : "Close"}
            </Button>
            {detail.can_override ? (
              <Button type="submit" variant="danger" loading={saving}>
                Approve anyway
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RejectDialog({
  documentId,
  onClose,
  onRejected,
}: {
  documentId: string;
  onClose: () => void;
  onRejected: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (reason.trim().length < 3) {
      setError("Write a short reason.");
      return;
    }
    setSaving(true);
    try {
      await api.post(`/api/v1/documents/${documentId}/reject`, { reason: reason.trim() });
      onRejected();
    } catch (caught) {
      setError(errorMessage(caught, "Could not reject this document."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reject this document?</DialogTitle>
          <DialogDescription>It stays in your documents, marked as rejected.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label htmlFor="rejection-reason">Reason</Label>
            <Textarea
              id="rejection-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={500}
              autoFocus
              aria-invalid={Boolean(error)}
            />
            {error ? <FieldError>{error}</FieldError> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={saving}>
              Reject
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
