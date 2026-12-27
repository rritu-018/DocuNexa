import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MarketingPage, PageIntro, WorkflowStrip } from "@/components/marketing/content";
import { Button } from "@/components/ui/button";
import { DemoButton } from "@/components/marketing/demo-button";

export const metadata: Metadata = {
  title: "Workflow",
  description:
    "From upload to a defensible export: magic-byte checks, labelled OCR extraction, deterministic validation, human review with reasons, and approved-only CSV exports.",
};

const notes = [
  {
    title: "Deterministic fallback",
    body: "No key? The rules extractor still runs, labelled heuristic.",
  },
  {
    title: "Bounded retries",
    body: "Three attempts with backoff; no infinite OCR loops.",
  },
  {
    title: "Reasoned overrides",
    body: "Owners and admins only, minimum 10-character reason.",
  },
] as const;

export default function WorkflowPage() {
  return (
    <MarketingPage>
      <PageIntro
        eyebrow="Workflow"
        title="From upload to a defensible export."
        intro="Each step has a durable record. Jobs survive restarts, extraction runs keep their provider and attempt number, and a rejected document stays rejected with its reason."
      />

      <section className="border-b border-line bg-surface-muted">
        <div className="mx-auto w-full max-w-[1180px] px-4 py-10 sm:px-8 sm:py-20">
          <WorkflowStrip />

          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {notes.map((note) => (
              <div key={note.title} className="rounded-lg border border-line bg-surface px-4 py-3.5">
                <p className="text-[11.5px] font-medium text-ink">{note.title}</p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-ink-soft">{note.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-12 flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/product">
                Back to the product <ArrowRight />
              </Link>
            </Button>
            <DemoButton variant="secondary" />
          </div>
        </div>
      </section>
    </MarketingPage>
  );
}
