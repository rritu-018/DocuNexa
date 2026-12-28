import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { AskExample } from "@/components/marketing/ask-example";
import { ClosingCall, StepList } from "@/components/marketing/content";
import { DemoButton } from "@/components/marketing/demo-button";
import { Button } from "@/components/ui/button";

const results = [
  {
    field: "Joining date",
    value: "1 February 2027",
    source: "will commence employment on 1 February 2027",
    note: "Found, with the line it came from.",
  },
  {
    field: "Notice period",
    value: null,
    source: null,
    note: "Not in the file, so it says so instead of guessing.",
  },
  {
    field: "Total",
    value: "1,350.00",
    source: "Total due 1,350.00",
    note: "The subtotal and tax add up to 1,296.00, so it asks you to check.",
  },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen bg-paper">
      <SiteHeader />

      <main id="main-content" tabIndex={-1}>
        <section className="overflow-hidden bg-field text-white">
          <AskExample>
            <h1 className="font-display text-[clamp(2.5rem,5.4vw,4.25rem)] leading-[1.02] tracking-[-0.035em]">
              Ask any document. See where the answer came from.
            </h1>
            <p className="mt-5 max-w-[30rem] text-[18px] leading-[1.55] text-white/90">
              Upload a file and type what you want to know. DocuNexa reads it, answers, and quotes
              the line behind each answer so you can check it.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild size="lg" variant="light">
                <Link href="/signup">Create an account</Link>
              </Button>
              <DemoButton variant="on-field" label="Open a demo workspace" />
            </div>
          </AskExample>
        </section>

        <section className="mx-auto w-full max-w-[1180px] px-4 py-16 sm:px-8 sm:py-24">
          <h2 className="max-w-[18ch] font-display text-[clamp(1.9rem,3.6vw,2.75rem)] leading-[1.08] text-ink">
            From a pile of files to a clean spreadsheet
          </h2>
          <StepList className="mt-10" />
        </section>

        <section className="border-y border-line bg-surface">
          <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-4 py-16 sm:px-8 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:gap-20">
            <div>
              <h2 className="font-display text-[clamp(1.9rem,3.6vw,2.75rem)] leading-[1.08] text-ink">
                It tells you when it isn&apos;t sure
              </h2>
              <p className="mt-5 max-w-[34rem] text-[17px] leading-[1.6] text-ink-soft">
                Reading a bad scan is hard, and a confident wrong answer is worse than none.
                DocuNexa shows you what to check first. Anything you correct stays corrected, even
                if the file is read again.
              </p>
            </div>
            <dl className="divide-y divide-line border-y border-line">
              {results.map((item) => (
                <div key={item.field} className="grid gap-x-8 gap-y-1 py-5 sm:grid-cols-[9rem_1fr]">
                  <dt className="text-[15px] text-muted">{item.field}</dt>
                  <dd>
                    <p
                      className={
                        item.value
                          ? "text-[19px] font-semibold text-ink"
                          : "text-[19px] text-muted"
                      }
                    >
                      {item.value ?? "Not found in the document"}
                    </p>
                    {item.source ? (
                      <p className="mt-1.5 text-[15px]">
                        <mark className="marker">{item.source}</mark>
                      </p>
                    ) : null}
                    <p className="mt-2 text-[15px] text-ink-soft">{item.note}</p>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="mx-auto w-full max-w-[1180px] px-4 py-16 sm:px-8 sm:py-24">
          <h2 className="font-display text-[clamp(1.9rem,3.6vw,2.75rem)] leading-[1.08] text-ink">
            Bring whatever you have
          </h2>
          <p className="mt-6 max-w-[24ch] text-[clamp(1.5rem,4.2vw,3.1rem)] font-light leading-[1.2] tracking-[-0.02em] text-accent sm:max-w-none">
            PDFs, phone photos, scans, Word, Excel, PowerPoint, OpenDocument, web pages and plain
            text.
          </p>
          <p className="mt-6 max-w-[40rem] text-[17px] leading-[1.6] text-ink-soft">
            Up to 10 files at a time, 15 MB each. Old .doc and .xls files and HEIC photos need
            converting first, and DocuNexa tells you how.
          </p>
        </section>

        <ClosingCall />
      </main>

      <SiteFooter />
    </div>
  );
}
