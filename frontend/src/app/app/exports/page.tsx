import { PageHeader } from "@/components/app/page-header";
import { Alert } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { ExportRecord } from "@/lib/api/types";
import { ExportWorkspace } from "./export-workspace";

export const dynamic = "force-dynamic";

export const metadata = { title: "Export" };

export default async function ExportsPage() {
  let exports: ExportRecord[] | null = null;
  let error: string | null = null;
  try {
    exports = await serverApi<ExportRecord[]>("/api/v1/exports");
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load exports.";
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Export" />

      {error ? (
        <Alert tone="danger" title="Could not load exports">
          {error}
        </Alert>
      ) : null}

      {exports ? <ExportWorkspace exports={exports} /> : null}
    </div>
  );
}
