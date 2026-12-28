import type { Metadata } from "next";
import { MarketingPage, PageIntro, Points, StepList } from "@/components/marketing/content";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "Add your files, say what you want, check the answers against the document, and export the approved ones.",
};

const details = [
  {
    title: "The file can't be read",
    body: "DocuNexa tries up to three times, then tells you why it failed. Your file is kept, and you can start it again.",
  },
  {
    title: "The scan is poor",
    body: "Text it is unsure of is marked, with a score where there is one, so you know where to look first.",
  },
  {
    title: "The numbers don't add up",
    body: "A serious mismatch blocks approval. An owner or admin can approve anyway, but has to write down why.",
  },
  {
    title: "The AI service is down",
    body: "The file is tried again. If that doesn't help, the built-in rules read it and the document says so.",
  },
] as const;

export default function WorkflowPage() {
  return (
    <MarketingPage>
      <PageIntro
        title="Four steps, and you check the third"
        intro="DocuNexa does the reading. You decide what's right before anything leaves the workspace."
      />
      <section className="border-b border-line bg-surface">
        <div className="mx-auto w-full max-w-[1180px] px-4 py-14 sm:px-8 sm:py-20">
          <StepList />
        </div>
      </section>
      <Points title="When something goes wrong" points={details} />
    </MarketingPage>
  );
}
