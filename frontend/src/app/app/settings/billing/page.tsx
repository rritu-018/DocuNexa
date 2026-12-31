import Link from "next/link";
import { SettingsHeader } from "@/components/app/sections";
import { SettingsSection } from "@/components/app/settings-section";
import { Alert } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { DashboardResponse, WorkspaceSettings } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export const metadata = { title: "Plan" };

export default async function PlanPage() {
  let settings: WorkspaceSettings | null = null;
  let dashboard: DashboardResponse | null = null;
  let error: string | null = null;
  try {
    [settings, dashboard] = await Promise.all([
      serverApi<WorkspaceSettings>("/api/v1/settings"),
      serverApi<DashboardResponse>("/api/v1/dashboard?days=30"),
    ]);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load this page.";
  }

  return (
    <div className="space-y-6">
      <SettingsHeader />
      {error ? (
        <Alert tone="danger" title="Could not load this page">
          {error}
        </Alert>
      ) : null}
      {settings && dashboard ? (
        <div>
          <SettingsSection title="Your plan">
            <p className="font-display text-[1.5rem] leading-snug text-ink">Nothing to pay</p>
            <p className="text-[15px] leading-relaxed text-ink-soft">
              DocuNexa does not take payments or ask for a card. There is also no uptime guarantee, support contract or
              compliance certificate.{" "}
              <Link href="/privacy#compliance" className="focus-ring rounded text-ink underline underline-offset-4">
                What that means
              </Link>
            </p>
          </SettingsSection>
          <SettingsSection title="Used so far">
            <Facts
              rows={[
                ["Documents", dashboard.metrics.total_documents.toLocaleString("en-US")],
                ["Approved", dashboard.metrics.approved_documents.toLocaleString("en-US")],
              ]}
            />
          </SettingsSection>
          <SettingsSection title="This workspace">
            <Facts
              rows={[
                [
                  "Documents read by",
                  settings.provider.mode === "ai"
                    ? [settings.provider.label, settings.provider.model].filter(Boolean).join(", ")
                    : "Built-in rules, without AI",
                ],
                ["Files stored in", settings.storage_backend],
                ["Upload limit", `${settings.max_files_per_upload} files at a time, ${settings.max_upload_mb} MB each`],
                ["Workspace ID", settings.workspace_id],
              ]}
            />
          </SettingsSection>
        </div>
      ) : null}
    </div>
  );
}

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="space-y-2.5 text-[15px]">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-wrap justify-between gap-x-6">
          <dt className="text-muted">{label}</dt>
          <dd className="numeric break-all text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
