import { PageHeader } from "@/components/app/page-header";
import { Alert } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { DuplicateCandidate } from "@/lib/api/types";
import { DuplicatesDesk } from "./duplicates-desk";

export const dynamic = "force-dynamic";

export const metadata = { title: "Duplicates" };

export default async function DuplicatesPage() {
  let candidates: DuplicateCandidate[] | null = null;
  let error: string | null = null;
  try {
    candidates = await serverApi<DuplicateCandidate[]>("/api/v1/duplicates?limit=200");
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load duplicate candidates.";
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Duplicates"
        description="Files that look like the same document. Deciding never deletes, merges or locks either one."
      />

      {error ? (
        <Alert tone="danger" title="Could not load duplicate candidates">
          {error}
        </Alert>
      ) : null}

      {candidates ? <DuplicatesDesk candidates={candidates} /> : null}
    </div>
  );
}
