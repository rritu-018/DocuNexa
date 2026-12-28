import type { Metadata } from "next";
import Image from "next/image";
import { MarketingPage, PageIntro, Points } from "@/components/marketing/content";

export const metadata: Metadata = {
  title: "Product",
  description:
    "What DocuNexa does: reads almost any file, answers what you ask, quotes its source, flags what looks wrong and exports the result.",
};

const reading = [
  {
    title: "Ask in your own words",
    body: "Name the values you need, or ask for a list or a table. You can change the request later and have the file read again.",
  },
  {
    title: "Answers you can check",
    body: "When an answer is copied from the file, the line is quoted under it. If a quote isn't really in the file, DocuNexa drops it and flags the answer.",
  },
  {
    title: "Invoices get extra checks",
    body: "For invoices, receipts, credit notes and purchase orders it also fills in the usual fields and checks that dates and totals make sense.",
  },
  {
    title: "Spots repeats",
    body: "It points out files that look like the same document, side by side, and leaves the decision to you.",
  },
] as const;

const control = [
  {
    title: "AI only if you allow it",
    body: "Your text goes to an outside AI service only after an owner or admin turns that on. Until then, built-in rules look for the labels you type.",
  },
  {
    title: "Your corrections stay",
    body: "A value you fix is never overwritten, and the old value and your reason are kept.",
  },
  {
    title: "Private files",
    body: "Files are never on a public address. Links to them expire and only work for the person they were made for.",
  },
  {
    title: "A record of every decision",
    body: "Uploads, corrections, approvals and exports are logged with who and when. The log can't be edited.",
  },
] as const;

export default function ProductPage() {
  return (
    <MarketingPage>
      <PageIntro
        title="The answer and its source, side by side"
        intro="DocuNexa reads your files, pulls out what you asked for, and puts each answer next to the document so a person can confirm it."
      />
      <section className="border-b border-line bg-surface">
        <figure className="mx-auto w-full max-w-[1180px] px-4 py-12 sm:px-8 sm:py-16">
          <Image
            src="/product-document.webp"
            alt="A lease open in DocuNexa: the file on the left, and on the right each answer with the line it came from"
            width={1440}
            height={900}
            className="h-auto w-full rounded-xl border border-line shadow-lift"
            priority
          />
          <figcaption className="mt-4 text-[15px] text-muted">
            A made-up lease, read with the built-in rules and no AI.
          </figcaption>
        </figure>
      </section>
      <Points title="What it reads for you" points={reading} />
      <div className="border-t border-line" />
      <Points title="What stays in your hands" points={control} />
    </MarketingPage>
  );
}
