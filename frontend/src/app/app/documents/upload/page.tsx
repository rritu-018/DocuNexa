import Link from "next/link";
import { ArrowLeft } from "lucide-react";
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
        title="Upload documents"
        description="Add your files and say what you want to know. You check the answers next to the file."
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
