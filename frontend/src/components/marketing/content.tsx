import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { DemoButton } from "@/components/marketing/demo-button";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const steps = [
  {
    title: "Add your files",
    body: "Drop in up to ten at once. DocuNexa checks what each file really is, not just its name.",
  },
  {
    title: "Say what you want",
    body: "Type it as you'd say it: “tenant, monthly rent and a table of all payments”.",
  },
  {
    title: "Check the answers",
    body: "The file sits next to the answers, with the source line under each one. Fix anything that's off.",
  },
  {
    title: "Export",
    body: "Download a CSV for your spreadsheet. Only approved documents go in unless you choose otherwise.",
  },
] as const;

/** The four steps, in the order they happen. */
export function StepList({ className }: { className?: string }) {
  return (
    <ol className={cn("grid gap-x-8 gap-y-9 sm:grid-cols-2 lg:grid-cols-4", className)}>
      {steps.map((step, index) => (
        <li key={step.title} className="border-t-2 border-accent pt-4">
          <h3 className="text-[19px] font-semibold text-ink">
            {index + 1}. {step.title}
          </h3>
          <p className="mt-2 text-[16px] leading-[1.6] text-ink-soft">{step.body}</p>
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
        <ClosingCall />
      </main>
      <SiteFooter />
    </div>
  );
}

export function PageIntro({ title, intro }: { title: string; intro: string }) {
  return (
    <div className="bg-field text-white">
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-14 pt-12 sm:px-8 sm:pb-20 sm:pt-20">
        <h1 className="max-w-[20ch] font-display text-[clamp(2.25rem,5vw,3.75rem)] leading-[1.04] tracking-[-0.03em]">
          {title}
        </h1>
        <p className="mt-5 max-w-[38rem] text-[18px] leading-[1.55] text-white/90">{intro}</p>
      </div>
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
    <section className="mx-auto grid w-full max-w-[1180px] gap-8 px-4 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16">
      <h2 className="max-w-[16ch] font-display text-[clamp(1.75rem,3.2vw,2.4rem)] leading-[1.1] text-ink">
        {title}
      </h2>
      <dl className="grid gap-x-12 gap-y-9 sm:grid-cols-2">
        {points.map((point) => (
          <div key={point.title}>
            <dt className="text-[18px] font-semibold text-ink">{point.title}</dt>
            <dd className="mt-1.5 text-[16px] leading-[1.6] text-ink-soft">{point.body}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ClosingCall() {
  return (
    <section className="bg-rail text-white">
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 py-14 sm:px-8 sm:py-16 md:flex-row md:items-center md:justify-between">
        <h2 className="max-w-[22ch] font-display text-[clamp(1.75rem,3.2vw,2.4rem)] leading-[1.1]">
          Try it with a file you already know the answers to
        </h2>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg" variant="light">
            <Link href="/signup">Create an account</Link>
          </Button>
          <DemoButton variant="on-field" label="Open a demo workspace" />
        </div>
      </div>
    </section>
  );
}
