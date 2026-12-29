import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { cn } from "@/lib/utils";

const steps = [
  {
    title: "Upload your documents",
    body: "Up to ten at once: invoices, receipts, EMI and bank statements, as PDFs, scans, Word or Excel.",
  },
  {
    title: "Say what you need",
    body: "In your own words: “borrower, loan account and a table of every EMI with principal and interest”.",
  },
  {
    title: "OCR reads, AI extracts",
    body: "Scans are turned into text first. AI then finds what you asked for and lays it out as values, lists or tables.",
  },
  {
    title: "Check it and download",
    body: "Fix anything that looks off, approve the document and download your data as Excel, CSV, PDF, Word, JSON and more.",
  },
] as const;

/** The four steps, in the order they happen. */
export function StepList({ className }: { className?: string }) {
  return (
    <ol className={cn("divide-y divide-line border-y border-line", className)}>
      {steps.map((step, index) => (
        <li
          key={step.title}
          className="grid gap-x-8 gap-y-2 py-7 sm:grid-cols-[3rem_minmax(0,5fr)_minmax(0,6fr)] sm:items-baseline sm:py-9"
        >
          <span className="font-display text-[28px] leading-none text-accent">{index + 1}</span>
          <h2 className="font-display text-[clamp(1.4rem,1.2vw+1rem,1.9rem)] leading-tight text-ink">
            {step.title}
          </h2>
          <p className="max-w-[34rem] text-[17px] leading-[1.6] text-ink-soft">{step.body}</p>
        </li>
      ))}
    </ol>
  );
}

/** Shared shell for the Product, How it works and About pages. */
export function MarketingPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-paper">
      <SiteHeader />
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}

export function PageIntro({ title, intro }: { title: string; intro: string }) {
  return (
    <div className="site-container grid gap-x-8 gap-y-6 pb-14 pt-16 sm:pb-20 sm:pt-28 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end">
      <h1 className="hero-head max-w-[14ch] font-display text-ink">{title}</h1>
      <p className="lead max-w-[32rem] text-ink-soft lg:pb-2">{intro}</p>
    </div>
  );
}

/** Pairs of a claim and its explanation, for reading rather than scanning. */
export function Points({
  title,
  points,
}: {
  title: string;
  points: readonly { title: string; body: string }[];
}) {
  return (
    <section className="site-container grid gap-10 pt-20 sm:pt-32 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <h2 className="section-head max-w-[14ch] font-display text-ink">{title}</h2>
      <dl className="divide-y divide-line border-y border-line">
        {points.map((point) => (
          <div
            key={point.title}
            className="grid gap-x-8 gap-y-1.5 py-6 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
          >
            <dt className="text-[18px] font-semibold text-ink">{point.title}</dt>
            <dd className="text-[16px] leading-[1.6] text-ink-soft">{point.body}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
