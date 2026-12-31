"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api, ApiError, errorMessage } from "@/lib/api/client";
import type { TrainingScope, WorkspaceSettings } from "@/lib/api/types";
import { SettingsSection } from "@/components/app/settings-section";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, Input, Label } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox, Switch } from "@/components/ui/toggle";

const trainingScopes: { value: TrainingScope; label: string }[] = [
  { value: "none", label: "No" },
  { value: "own_model_only", label: "Yes, for a model only this workspace uses" },
  { value: "shared_model", label: "Yes, for the model all workspaces share" },
];

export function SettingsForm({ settings, children }: { settings: WorkspaceSettings; children?: React.ReactNode }) {
  const router = useRouter();
  const canManage = settings.role === "owner" || settings.role === "admin";

  const [name, setName] = useState(settings.workspace_name);
  const [threshold, setThreshold] = useState(settings.review_confidence_threshold);
  const [rounding, setRounding] = useState(settings.rounding_tolerance);
  const [futureDays, setFutureDays] = useState(String(settings.suspicious_future_days));
  const [types, setTypes] = useState<string[]>(settings.enabled_document_types);
  const [duplicatesEnabled, setDuplicatesEnabled] = useState(settings.duplicate_detection_enabled);
  const [minScore, setMinScore] = useState(settings.duplicate_min_score);

  const [externalApi, setExternalApi] = useState(settings.external_api_allowed);
  const [trainingScope, setTrainingScope] = useState(settings.training_scope);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const consentDirty =
    externalApi !== settings.external_api_allowed || trainingScope !== settings.training_scope;
  const dirty =
    name !== settings.workspace_name ||
    threshold !== settings.review_confidence_threshold ||
    rounding !== settings.rounding_tolerance ||
    futureDays !== String(settings.suspicious_future_days) ||
    duplicatesEnabled !== settings.duplicate_detection_enabled ||
    minScore !== settings.duplicate_min_score ||
    consentDirty ||
    [...types].sort().join() !== [...settings.enabled_document_types].sort().join();

  function reset() {
    setName(settings.workspace_name);
    setThreshold(settings.review_confidence_threshold);
    setRounding(settings.rounding_tolerance);
    setFutureDays(String(settings.suspicious_future_days));
    setTypes(settings.enabled_document_types);
    setDuplicatesEnabled(settings.duplicate_detection_enabled);
    setMinScore(settings.duplicate_min_score);
    setExternalApi(settings.external_api_allowed);
    setTrainingScope(settings.training_scope);
    setError(null);
    setFieldErrors({});
  }

  async function save() {
    setError(null);
    setFieldErrors({});
    const days = Number.parseInt(futureDays, 10);
    if (!Number.isFinite(days) || days < 0 || days > 3650) {
      setFieldErrors({ suspicious_future_days: "Choose a number between 0 and 3650." });
      return;
    }
    if (types.length === 0) {
      setFieldErrors({ enabled_document_types: "Keep at least one document type enabled." });
      return;
    }
    setSaving(true);
    try {
      await api.patch<WorkspaceSettings>("/api/v1/settings", {
        workspace_name: name.trim(),
        review_confidence_threshold: threshold,
        rounding_tolerance: rounding,
        suspicious_future_days: days,
        enabled_document_types: types,
        duplicate_detection_enabled: duplicatesEnabled,
        duplicate_min_score: minScore,
        // Sent only when changed, because each save is recorded as a decision.
        ...(consentDirty
          ? { external_api_allowed: externalApi, training_scope: trainingScope }
          : {}),
      });
      toast.success("Settings saved");
      router.refresh();
    } catch (caught) {
      if (caught instanceof ApiError) setFieldErrors(caught.fieldErrors);
      setError(errorMessage(caught, "Could not save settings."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      {!canManage ? (
        <p className="mb-6 rounded-lg bg-field px-4 py-3 text-[15px] text-ink-soft">
          Only owners and admins can change these settings.
        </p>
      ) : null}

      <SettingsSection title="Workspace">
        <div>
          <Label htmlFor="workspace-name">Name</Label>
          <Input
            id="workspace-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={120}
            disabled={!canManage}
          />
          {fieldErrors.workspace_name ? <FieldError>{fieldErrors.workspace_name}</FieldError> : null}
        </div>
      </SettingsSection>

      <SettingsSection title="AI" description="For documents you add from now on.">
        {settings.provider.failing ? (
          <p className="rounded-lg bg-warning-soft px-4 py-3 text-[14.5px] text-warning">
            The AI did not answer for the last few documents, so the built-in rules read them.
          </p>
        ) : null}
        <div className="flex items-start justify-between gap-6">
          <div>
            <Label htmlFor="external-api" className="mb-0">
              Read documents with AI
            </Label>
            <FieldHint>
              Sends the text of each document to an outside AI service. When off, built-in rules read it here.
            </FieldHint>
          </div>
          <Switch id="external-api" checked={externalApi} onCheckedChange={setExternalApi} disabled={!canManage} />
        </div>
        <div>
          <Label htmlFor="training-scope">Train DocuNexa&apos;s own model with approved documents</Label>
          <Select
            value={trainingScope}
            onValueChange={(value) => setTrainingScope(value as TrainingScope)}
            disabled={!canManage}
          >
            <SelectTrigger id="training-scope">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {trainingScopes.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {fieldErrors.training_scope ? (
            <FieldError>{fieldErrors.training_scope}</FieldError>
          ) : (
            <FieldHint>
              Emails, phone numbers and bank details are masked first. Turning this off deletes the saved copies, but
              a trained model keeps what it learned.
            </FieldHint>
          )}
        </div>
      </SettingsSection>

      <SettingsSection title="Checks" description="What gets marked for a person to look at.">
        <Slider
          id="threshold"
          label="Mark values the reader is less sure of than"
          shown={`${Math.round(threshold * 100)}%`}
          min={0}
          max={1}
          step={0.01}
          value={threshold}
          onChange={setThreshold}
          disabled={!canManage}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <Label htmlFor="rounding-tolerance">Totals may be off by</Label>
            <Input
              id="rounding-tolerance"
              value={rounding}
              onChange={(event) => setRounding(event.target.value)}
              inputMode="decimal"
              disabled={!canManage}
            />
            {fieldErrors.rounding_tolerance ? <FieldError>{fieldErrors.rounding_tolerance}</FieldError> : null}
          </div>
          <div>
            <Label htmlFor="future-days">Days a date may lie ahead</Label>
            <Input
              id="future-days"
              type="number"
              min={0}
              max={3650}
              value={futureDays}
              onChange={(event) => setFutureDays(event.target.value)}
              disabled={!canManage}
            />
            {fieldErrors.suspicious_future_days ? <FieldError>{fieldErrors.suspicious_future_days}</FieldError> : null}
          </div>
        </div>
        <fieldset>
          <legend className="mb-2.5 text-[14px] font-medium text-ink">Document types you expect</legend>
          <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
            {settings.document_types.map((option) => (
              <label key={option.value} className="flex cursor-pointer items-center gap-2.5 text-[15px] text-ink-soft">
                <Checkbox
                  checked={types.includes(option.value)}
                  disabled={!canManage}
                  onCheckedChange={(value) => {
                    if (value === true) setTypes((current) => [...current, option.value]);
                    else setTypes((current) => current.filter((item) => item !== option.value));
                  }}
                />
                {option.label}
              </label>
            ))}
          </div>
          {fieldErrors.enabled_document_types ? (
            <FieldError>{fieldErrors.enabled_document_types}</FieldError>
          ) : (
            <FieldHint>Other types are still read, and marked.</FieldHint>
          )}
        </fieldset>
      </SettingsSection>

      <SettingsSection title="Duplicates">
        <div className="flex items-center justify-between gap-6">
          <Label htmlFor="duplicates" className="mb-0">
            Look for duplicates
          </Label>
          <Switch
            id="duplicates"
            checked={duplicatesEnabled}
            onCheckedChange={setDuplicatesEnabled}
            disabled={!canManage}
          />
        </div>
        {duplicatesEnabled ? (
          <Slider
            id="min-score"
            label="Show pairs that score at least"
            hint="Lower finds more pairs, and more that are not duplicates."
            shown={`${minScore} of 100`}
            min={1}
            max={100}
            step={1}
            value={minScore}
            onChange={setMinScore}
            disabled={!canManage}
          />
        ) : null}
      </SettingsSection>

      {children}

      {error || dirty ? (
        <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 mt-4 flex flex-wrap items-center justify-end gap-2 rounded-xl bg-raised p-3 pl-5 shadow-lift lg:bottom-5">
          <p role={error ? "alert" : "status"} className={`mr-auto text-[15px] ${error ? "text-danger" : "text-ink"}`}>
            {error ?? "Unsaved changes"}
          </p>
          <Button variant="ghost" onClick={reset} disabled={saving}>
            Discard
          </Button>
          <Button onClick={save} loading={saving} disabled={!dirty}>
            Save
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Slider({
  id,
  label,
  hint,
  shown,
  onChange,
  ...input
}: {
  id: string;
  label: string;
  hint?: string;
  shown: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  disabled: boolean;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <Label htmlFor={id} className="mb-0">
          {label}
        </Label>
        <span className="numeric shrink-0 text-[15px] font-medium text-ink">{shown}</span>
      </div>
      <input
        id={id}
        type="range"
        {...input}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-3 w-full accent-brand"
      />
      {hint ? <FieldHint>{hint}</FieldHint> : null}
    </div>
  );
}
