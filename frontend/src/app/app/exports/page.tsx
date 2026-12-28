import { ArrowRight, FileStack } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { ExportRecord } from "@/lib/api/types";
import { ExportWorkspace } from "./export-workspace";

export const dynamic = "force-dynamic";

export const metadata = { title: "Exports" };

export default async function ExportsPage() {
  let exports: ExportRecord[] | null = null;
  let error: string | null = null;
  try {
    exports = await serverApi<ExportRecord[]>("/api/v1/exports");
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load exports.";
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Exports"
        description="Download the documents that match your filters as a CSV. Only approved documents are included unless you turn that off."
        actions={
          <Button asChild variant="secondary">
            <Link href="/app/documents">
              <FileStack /> Document library <ArrowRight />
            </Link>
          </Button>
        }
      />

      {error ? (
        <Alert tone="danger" title="Could not load exports">
          {error}
        </Alert>
      ) : null}

      {exports ? <ExportWorkspace exports={exports} /> : null}
    </div>
  );
}
