import Link from "next/link";
import { ReviewHeader } from "@/components/app/sections";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState } from "@/components/ui/primitives";
import { ApiError } from "@/lib/api/client";
import { serverApi } from "@/lib/api/server";
import type { DocumentDetail, DuplicateCandidate, ReviewQueue } from "@/lib/api/types";
import { DocumentWorkspace } from "../documents/[id]/document-workspace";
import { QueueStrip } from "./queue-strip";

export const dynamic = "force-dynamic";

export const metadata = { title: "Review" };

const PAGE_SIZE = 50;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function place(id: string) {
  return `/app/review?doc=${id}`;
}

async function loadDetail(id: string) {
  try {
    return await serverApi<DocumentDetail>(`/api/v1/documents/${encodeURIComponent(id)}`);
  } catch (error) {
    // Deleted, or from another workspace.
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
}

/** The waiting documents on top, and the open one ready to decide below. */
export default async function ReviewPage({ searchParams }: { searchParams: SearchParams }) {
  const asked = (await searchParams).doc;
  let queue: ReviewQueue | null = null;
  let detail: DocumentDetail | null = null;
  let duplicates = 0;
  let error: string | null = null;
  try {
    const [loaded, candidates, wanted] = await Promise.all([
      serverApi<ReviewQueue>(`/api/v1/review?page_size=${PAGE_SIZE}`),
      // Only a number on the other tab; this page works without it.
      serverApi<DuplicateCandidate[]>("/api/v1/duplicates?limit=200").catch(() => []),
      typeof asked === "string" ? loadDetail(asked) : null,
    ]);
    queue = loaded;
    duplicates = candidates.filter((candidate) => candidate.status === "pending").length;
    const first = loaded.items[0];
    detail = wanted ?? (first ? await loadDetail(first.id) : null);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not load the review queue.";
  }

  const items = queue?.items ?? [];
  const openId = detail?.document.id;
  // After the open one, then from the start. One decided already is not in the
  // list, so its next is the first that waits.
  const at = items.findIndex((item) => item.id === openId);
  const following = items[(at + 1) % items.length];
  const next = following && following.id !== openId ? place(following.id) : null;

  return (
    <div className="flex flex-col gap-4 xl:h-[calc(100svh-4rem)]">
      <ReviewHeader toReview={queue?.total} duplicates={duplicates} />

      {error ? (
        <Alert tone="danger" title="Could not load the queue">
          {error}
        </Alert>
      ) : null}

      {openId && items.length > 0 ? <QueueStrip documents={items} openId={openId} /> : null}

      {detail && openId ? (
        <DocumentWorkspace key={openId} detail={detail} review={{ here: place(openId), next }} />
      ) : null}

      {queue && !detail ? (
        <EmptyState
          title="Nothing to review"
          description={
            queue.failed > 0
              ? `${queue.failed} file${queue.failed === 1 ? "" : "s"} could not be read.`
              : "Documents that need a second look appear here."
          }
          action={
            <Button asChild variant="secondary">
              {queue.failed > 0 ? (
                <Link href="/app/documents?processing=failed">See them</Link>
              ) : (
                <Link href="/app/documents">All documents</Link>
              )}
            </Button>
          }
        />
      ) : null}
    </div>
  );
}
