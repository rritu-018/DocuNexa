import { PageHeader } from "@/components/app/page-header";
import { Alert } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { WorkspaceSettings } from "@/lib/api/types";
import { PasswordForm } from "./password-form";
import { SettingsForm } from "./settings-form";

export const dynamic = "force-dynamic";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  let settings: WorkspaceSettings | null = null;
  let error: string | null = null;
  try {
    settings = await serverApi<WorkspaceSettings>("/api/v1/settings");
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load workspace settings.";
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        description="How this workspace checks documents, finds duplicates and uses AI. Every change is logged with your name."
      />

      {error ? (
        <Alert tone="danger" title="Could not load settings">
          {error}
        </Alert>
      ) : null}

      {/* A new key after each save shows the values as the server stored them. */}
      {settings ? <SettingsForm key={JSON.stringify(settings)} settings={settings} /> : null}
      {/* Demo visitors have no password to change. */}
      {settings && !settings.is_demo ? <PasswordForm /> : null}
    </div>
  );
}
