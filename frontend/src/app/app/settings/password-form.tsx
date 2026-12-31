"use client";

import { useState } from "react";
import { toast } from "sonner";
import { api, ApiError, errorMessage } from "@/lib/api/client";
import { SettingsSection } from "@/components/app/settings-section";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, Input, Label } from "@/components/ui/input";

export function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (next !== confirm) {
      setErrors({ confirm: "Passwords do not match." });
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await api.post("/api/v1/auth/change-password", {
        current_password: current,
        new_password: next,
      });
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Password changed", { description: "Your other devices were signed out." });
    } catch (caught) {
      const fields = caught instanceof ApiError ? caught.fieldErrors : {};
      setErrors(Object.keys(fields).length > 0 ? fields : { form: errorMessage(caught) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsSection title="Password" description="Changing it signs out your other devices.">
        <form onSubmit={submit} className="grid gap-4">
          <div>
            <Label htmlFor="current-password">Current password</Label>
            <Input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
              aria-invalid={Boolean(errors.current_password)}
              required
            />
            {errors.current_password ? <FieldError>{errors.current_password}</FieldError> : null}
          </div>
          <div>
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(event) => setNext(event.target.value)}
              aria-invalid={Boolean(errors.new_password)}
              maxLength={200}
              required
            />
            {errors.new_password ? (
              <FieldError>{errors.new_password}</FieldError>
            ) : (
              <FieldHint>At least 10 characters, with a letter and a number.</FieldHint>
            )}
          </div>
          <div>
            <Label htmlFor="confirm-password">Repeat new password</Label>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              aria-invalid={Boolean(errors.confirm)}
              maxLength={200}
              required
            />
            {errors.confirm ? <FieldError>{errors.confirm}</FieldError> : null}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="secondary" loading={saving}>
              Change password
            </Button>
            {errors.form ? <FieldError>{errors.form}</FieldError> : null}
          </div>
        </form>
    </SettingsSection>
  );
}
