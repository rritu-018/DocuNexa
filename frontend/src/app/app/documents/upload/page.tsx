import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { WorkspaceSettings } from "@/lib/api/types";
import { UploadWorkspace } from "./upload-workspace";

export const metadata = { title: "Upload" };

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

  if (settings?.role === "reviewer") {
    return (
      <EmptyState
        title="Reviewers cannot upload"
        description="Ask an owner or admin of this workspace for the member role."
      />
    );
  }
  return (
    <div className="mx-auto max-w-[760px] space-y-6">
      <PageHeader title="Upload" />
      <UploadWorkspace
        ai={ai}
        maxFiles={settings?.max_files_per_upload ?? 10}
        maxMegabytes={settings?.max_upload_mb ?? 15}
      />
    </div>
  );
}
