import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { WorkspaceSettings } from "@/lib/api/types";
import { UploadWorkspace } from "./upload-workspace";

export const metadata = { title: "Upload documents" };

export const dynamic = "force-dynamic";

export default async function UploadPage() {
  // The page still works without this; it only decides which notice and limits to show.
  const settings = await serverApi<WorkspaceSettings>("/api/v1/settings").catch(() => null);
  const provider = settings?.provider;
  const ai = !provider
    ? null
    : provider.mode === "ai"
      ? provider.failing
        ? "failing"
        : "on"
      : provider.configured
        ? "not-allowed"
        : "not-configured";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Upload documents"
        description="Add your files and say what data you need. You check the result next to the file."
        actions={
          <Button asChild variant="ghost">
            <Link href="/app/documents">
              <ArrowLeft /> Back to library
            </Link>
          </Button>
        }
      />
      {settings?.role === "reviewer" ? (
        <Alert tone="neutral" title="Your role cannot upload">
          Reviewers check and approve documents. Ask an owner or admin of this workspace for the
          member role to add files.
        </Alert>
      ) : (
        <UploadWorkspace
          ai={ai}
          maxFiles={settings?.max_files_per_upload ?? 10}
          maxMegabytes={settings?.max_upload_mb ?? 15}
        />
      )}
    </div>
  );
}
