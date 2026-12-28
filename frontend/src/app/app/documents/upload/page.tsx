import Link from "next/link";
import { ArrowLeft, UploadCloud } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { serverApi } from "@/lib/api/server";
import type { WorkspaceSettings } from "@/lib/api/types";
import { UploadWorkspace } from "./upload-workspace";

export const metadata = { title: "Upload documents" };

export const dynamic = "force-dynamic";

export default async function UploadPage() {
  // The page still works without this; it only decides which notice to show.
  const ai = await serverApi<WorkspaceSettings>("/api/v1/settings")
    .then(({ provider }) =>
      provider.mode === "ai" ? "on" : provider.configured ? "not-allowed" : "not-configured",
    )
    .catch(() => null);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={
          <>
            <UploadCloud className="size-3" /> Intake
          </>
        }
        title="Upload documents"
        description="Add any document, say what you want out of it, and review the answers next to the source. Files are verified and stored privately."
        actions={
          <Button asChild variant="ghost">
            <Link href="/app/documents">
              <ArrowLeft /> Back to library
            </Link>
          </Button>
        }
      />
      <UploadWorkspace ai={ai} />
    </div>
  );
}
