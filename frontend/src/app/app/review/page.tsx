import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DocumentTable } from "@/components/app/document-table";
import { ReviewHeader } from "@/components/app/sections";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState } from "@/components/ui/primitives";
import { serverApi } from "@/lib/api/server";
import type { DuplicateCandidate, ReviewQueue } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export const metadata = { title: "Review" };

const PAGE_SIZE = 50;

export default async function ReviewPage() {
  let queue: ReviewQueue | null = null;
  let duplicates = 0;
  let error: string | null = null;
  try {
    const [loaded, candidates] = await Promise.all([
      serverApi<ReviewQueue>(`/api/v1/review?page_size=${PAGE_SIZE}`),
      // Only a number on the other tab; this page works without it.
      serverApi<DuplicateCandidate[]>("/api/v1/duplicates?limit=200").catch(() => []),
    ]);
    queue = loaded;
    duplicates = candidates.filter((candidate) => candidate.status === "pending").length;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load the review queue.";
  }
  const first = queue?.items[0];

  return (
    <div className="space-y-6">
      <ReviewHeader
        toReview={queue?.total}
        duplicates={duplicates}
        actions={
          first ? (
            <Button asChild>
              <Link href={`/app/documents/${first.id}`}>
                Start reviewing <ArrowRight />
              </Link>
            </Button>
          ) : null
        }
      />

      {error ? (
        <Alert tone="danger" title="Could not load the queue">
          {error}
        </Alert>
      ) : null}

      {queue && queue.items.length === 0 ? (
        <EmptyState title="Nothing to review" description="Documents that need a second look appear here." />
      ) : null}

      {queue && queue.items.length > 0 ? (
        <DocumentTable documents={queue.items} caption="Documents to review" />
      ) : null}

      {queue && queue.total > queue.items.length ? (
        <Button asChild variant="secondary">
          <Link href="/app/documents?needs_review=true">See all {queue.total}</Link>
        </Button>
      ) : null}

      {queue && queue.failed > 0 ? (
        <p className="text-[14px] text-muted">
          <Link
            href="/app/documents?processing=failed"
            className="focus-ring rounded text-ink-soft underline underline-offset-4 hover:text-ink"
          >
            {queue.failed} file{queue.failed === 1 ? "" : "s"} could not be read
          </Link>
        </p>
      ) : null}
    </div>
  );
}
