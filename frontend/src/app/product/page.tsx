import type { Metadata } from "next";
import Image from "next/image";
import { MarketingPage, PageIntro, Points } from "@/components/marketing/content";

export const metadata: Metadata = {
  title: "Product",
  description:
    "DocuNexa reads invoices, receipts and loan statements with OCR, extracts the fields you name with AI, checks it and exports it as a spreadsheet.",
};

const reading = [
  {
    title: "Any form you need",
    body: "Ask for single values, a list or a table, in your own words. Change the request later and the file is read again.",
  },
  {
    title: "Scanned paperwork too",
    body: "OCR turns pages without text into text, so scanned statements and receipts can go in beside digital PDFs. Poor scans are flagged.",
  },
  {
    title: "Invoices get extra checks",
    body: "For invoices, receipts, credit notes and purchase orders the usual fields are filled in for you, and dates and totals are checked.",
  },
  {
    title: "Easy to check",
    body: "The file sits beside the result, with the line a value was copied from. Likely duplicates are pointed out too.",
  },
] as const;

const control = [
  {
    title: "AI only if you allow it",
    body: "Document text goes to an outside AI service only after an owner or admin turns that on. Until then, built-in rules look for the labels you type.",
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
        title="Financial documents in, clean data out"
        intro="Name the fields you need. OCR reads the page, and AI hands them back as values, lists or tables."
      />
      <section>
        <figure className="site-container">
          <Image
            src="/product-emi.webp"
            alt="An EMI statement open in DocuNexa, with the request and the extracted values beside the file"
            width={1440}
            height={900}
            className="h-auto w-full rounded-2xl shadow-lift outline-1 -outline-offset-1 outline-light/10"
            priority
          />
          <figcaption className="mt-4 text-[15px] text-muted">
            A made-up EMI statement, read here with OCR and the built-in rules, before AI is turned on.
          </figcaption>
        </figure>
      </section>
      <Points title="What it does for you" points={reading} />
      <Points title="What stays in your hands" points={control} />
      <div className="h-24 sm:h-36" />
    </MarketingPage>
  );
}
