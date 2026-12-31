import { ReviewHeader } from "@/components/app/sections";
import { Alert } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { DuplicateCandidate, ReviewQueue } from "@/lib/api/types";
import { DuplicatesDesk } from "./duplicates-desk";

export const dynamic = "force-dynamic";

export const metadata = { title: "Duplicates" };

export default async function DuplicatesPage() {
  let candidates: DuplicateCandidate[] | null = null;
  let toReview: number | undefined;
  let error: string | null = null;
  try {
    const [loaded, queue] = await Promise.all([
      serverApi<DuplicateCandidate[]>("/api/v1/duplicates?limit=200"),
      // Only a number on the other tab; this page works without it.
      serverApi<ReviewQueue>("/api/v1/review?page_size=1").catch(() => null),
    ]);
    candidates = loaded;
    toReview = queue?.total;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load duplicates.";
  }

  return (
    <div className="space-y-6 pb-24 lg:pb-16">
      <ReviewHeader
        toReview={toReview}
        duplicates={candidates?.filter((candidate) => candidate.status === "pending").length}
      />
      {error ? (
        <Alert tone="danger" title="Could not load duplicates">
          {error}
        </Alert>
      ) : null}
      {candidates ? (
        <div className="max-w-[1080px]">
          <DuplicatesDesk candidates={candidates} />
        </div>
      ) : null}
    </div>
  );
}
