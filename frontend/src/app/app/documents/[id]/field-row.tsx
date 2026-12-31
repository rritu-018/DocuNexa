"use client";

import { type FormEvent, useState } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError, errorMessage } from "@/lib/api/client";
import type { FieldRecord, ValidationRecord } from "@/lib/api/types";
import {
  amountFields,
  dateFields,
  documentTypeOptions,
  fieldLabel,
  isRequestedField,
} from "@/lib/document-fields";
import { parseRequestedValue } from "@/lib/extraction-request";
import { cn, formatDate, formatMoney } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function isError(validation: Pick<ValidationRecord, "severity">) {
  return validation.severity === "critical" || validation.severity === "error";
}

/** A finding in one short line. */
export function findingText(validation: ValidationRecord, currency: string | null) {
  if (validation.rule_id === "CONF_LOW") return "Not certain. Compare it with the file.";
  if (!validation.expected_value) return validation.message;
  const expected = /^-?\d+(\.\d+)?$/.test(validation.expected_value)
    ? formatMoney(validation.expected_value, currency)
    : validation.expected_value;
  return `${validation.message} Expected ${expected}.`;
}

function shownValue(field: FieldRecord, currency: string | null) {
  const value = field.current_value;
  if (!value) return null;
  if (amountFields.has(field.field_key)) return formatMoney(value, currency);
  if (dateFields.has(field.field_key)) return formatDate(value);
  if (field.field_key === "document_type") {
    return documentTypeOptions.find((option) => option.value === value)?.label ?? value;
  }
  return value;
}

export function FieldRow({
  documentId,
  field,
  findings,
  editable,
  editing,
  onEdit,
  onClose,
  onSaved,
  currency,
  unchecked = false,
}: {
  documentId: string;
  field: FieldRecord;
  findings: ValidationRecord[];
  editable: boolean;
  editing: boolean;
  onEdit: () => void;
  onClose: () => void;
  onSaved: () => void;
  currency: string | null;
  /** No AI looked for this value. */
  unchecked?: boolean;
}) {
  const label = fieldLabel(field.field_key, field.label);
  const open = findings.filter((finding) => finding.status === "failed");
  const waived = findings.filter((finding) => finding.status === "waived");
  const wrong = open.some(isError);

  if (editing) {
    return (
      <FieldEditor
        documentId={documentId}
        field={field}
        label={label}
        findings={open.map((finding) => findingText(finding, currency))}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  }

  const requested =
    isRequestedField(field.field_key) && field.current_value ? parseRequestedValue(field.current_value) : null;
  const table = requested?.kind === "table" ? requested : null;
  const value = shownValue(field, currency);
  const text =
    value ?? (!field.label ? "Empty" : unchecked && !field.human_modified ? "Not checked: AI unavailable" : "Not in the document");

  const body = (
    <>
      <span className="flex items-baseline gap-2 text-[14px] text-muted sm:w-36 sm:shrink-0">
        {label}
        {field.human_modified ? <span className="text-[12px]">(edited)</span> : null}
      </span>
      {table ? null : (
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "whitespace-pre-line break-words text-[16px] leading-snug",
              value ? "font-medium text-ink" : "text-muted",
              open.length > 0 && value && (wrong ? "mark-error" : "mark-check"),
            )}
          >
            {text}
          </span>
        </span>
      )}
    </>
  );

  return (
    <li className="group relative">
      {editable ? (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Correct ${label}`}
          className="focus-ring -mx-3 flex w-[calc(100%+1.5rem)] flex-col gap-x-4 gap-y-0.5 rounded-lg px-3 py-2.5 pr-11 text-left transition-colors hover:bg-ink/[0.05] sm:flex-row sm:items-baseline"
        >
          {body}
          <Pencil
            className="absolute right-1 top-3.5 size-3.5 text-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-70"
            aria-hidden
          />
        </button>
      ) : (
        <div className="flex flex-col gap-x-4 gap-y-0.5 py-2.5 sm:flex-row sm:items-baseline">{body}</div>
      )}
      {table ? (
        <div className="mb-3 max-h-96 overflow-auto rounded-lg bg-field">
          <table className="w-full text-left text-[14px]">
            <thead className="sticky top-0 bg-field text-[13px] text-muted">
              <tr>
                {table.columns.map((column) => (
                  <th key={column} className="px-3 py-2 font-normal">
                    {column.replace(/_/g, " ")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line border-t border-line">
              {table.rows.map((row, index) => (
                <tr key={index}>
                  {table.columns.map((column) => (
                    <td key={column} className="numeric px-3 py-2 align-top text-ink">
                      {row[column] || "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {open.length > 0 || waived.length > 0 || field.evidence ? (
        <div className="space-y-0.5 pb-2.5 text-[14px] leading-relaxed sm:pl-40">
          {open.map((finding) => (
            <p key={finding.id} className={isError(finding) ? "text-danger" : "text-warning"}>
              {findingText(finding, currency)}
            </p>
          ))}
          {waived.map((finding) => (
            <p key={finding.id} className="text-muted">
              Accepted: {findingText(finding, currency)}
            </p>
          ))}
          {field.evidence ? <p className="line-clamp-2 text-muted">“{field.evidence}”</p> : null}
        </div>
      ) : null}
    </li>
  );
}

/** Opens where the value was, so the file stays in view while correcting it. */
function FieldEditor({
  documentId,
  field,
  label,
  findings,
  onClose,
  onSaved,
}: {
  documentId: string;
  field: FieldRecord;
  label: string;
  findings: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [value, setValue] = useState(field.current_value ?? "");
  const [note, setNote] = useState("");
  const [valueError, setValueError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isDate = dateFields.has(field.field_key);
  const isAmount = amountFields.has(field.field_key);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setValueError(null);
    setNoteError(null);
    if (note.trim().length < 3) {
      setNoteError("Say in a few words why it changes.");
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/api/v1/documents/${documentId}/fields`, {
        corrections: [{ field_key: field.field_key, value: value.trim() === "" ? null : value.trim() }],
        note: note.trim(),
      });
      toast.success(`${label} corrected`);
      onSaved();
      onClose();
    } catch (caught) {
      const fields = caught instanceof ApiError ? caught.fieldErrors : {};
      if (fields.note) setNoteError(fields.note);
      else setValueError(fields[field.field_key] ?? fields.value ?? errorMessage(caught, "Could not save."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="py-2">
      <form
        onSubmit={submit}
        onKeyDown={(event) => {
          // A list that is open closes itself first.
          if (event.key === "Escape" && !event.defaultPrevented) onClose();
        }}
        className="-mx-3 space-y-3.5 rounded-xl bg-field p-4"
      >
        <div>
          <Label htmlFor="correction-value">{label}</Label>
          {field.field_key === "document_type" ? (
            <Select value={value || "unknown"} onValueChange={setValue}>
              <SelectTrigger id="correction-value">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {documentTypeOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : isRequestedField(field.field_key) ? (
            <Textarea
              id="correction-value"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              autoFocus
              maxLength={500000}
              rows={value.length > 120 || value.includes("\n") ? 8 : 2}
              aria-invalid={Boolean(valueError)}
            />
          ) : (
            <Input
              id="correction-value"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              type={isDate ? "date" : "text"}
              inputMode={isAmount ? "decimal" : undefined}
              autoFocus
              maxLength={500}
              aria-invalid={Boolean(valueError)}
            />
          )}
          {valueError ? <FieldError>{valueError}</FieldError> : null}
          {findings.map((finding) => (
            <p key={finding} className="mt-1.5 text-[13.5px] text-muted">
              {finding}
            </p>
          ))}
          {field.human_modified ? (
            <p className="mt-1.5 line-clamp-3 break-words text-[13.5px] text-muted">
              Read from the file: {field.original_value || "nothing"}
            </p>
          ) : null}
        </div>
        <div>
          <Label htmlFor="correction-note">Reason for the change</Label>
          <Input
            id="correction-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
            autoComplete="off"
            aria-invalid={Boolean(noteError)}
          />
          {noteError ? <FieldError>{noteError}</FieldError> : null}
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={saving}>
            Save
          </Button>
        </div>
      </form>
    </li>
  );
}
