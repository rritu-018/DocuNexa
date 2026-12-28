import type { Metadata } from "next";
import { MarketingPage, PageIntro, Points, StepList } from "@/components/marketing/content";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "Upload a file, say what data you need, let OCR and AI extract it, then check it and download a spreadsheet.",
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
        title="From file to data in four steps"
        intro="You do the asking and the final check. OCR and AI do the reading and typing in between."
      />
      <section className="site-container">
        <StepList />
      </section>
      <Points title="When something goes wrong" points={details} />
      <div className="h-24 sm:h-36" />
    </MarketingPage>
  );
}
